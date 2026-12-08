/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Leitura e estado do pedido de PDF de comprovantes do portal (spec 354 D1). O recorte e o filtro
 * são os gravados no pedido; a consulta repete, em SQL, a de `drizzle-contractor-delivery-proof.repository.ts`
 * da API (paridade das condições em `contractor-proof-stage.sql.ts`).
 */
import { buildContactLine } from '../domain/contractor-proof-contact.policy.js'
import { parseAdvancedFilter } from '../domain/contractor-proof-advanced-filter.policy.js'
import { buildAdvancedFilterCondition } from './contractor-proof-advanced-filter.sql.js'
import { sliceProofBatch } from '../domain/contractor-proof-batch.policy.js'
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql, type SQL } from 'drizzle-orm'

import { ContractorProofExportPermanentError } from '../application/generate-contractor-proof-export.use-case.js'
import {
  CONTRACTOR_PROOF_EXPORT_FAILURE,
  CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES,
  CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT,
  CONTRACTOR_PROOF_EXPORT_RETENTION_DAYS,
  CONTRACTOR_PROOF_EXPORT_SCOPE_KIND,
  CONTRACTOR_PROOF_EXPORT_STATUS,
} from '../../shared/contractor-proof-export.constant.js'
import type {
  ClaimedProofExport,
  ContractorProofExportRepositoryPort,
} from '../application/contractor-proof-export.port.js'
import { PROOF_REPORT_TEXT } from '../domain/contractor-proof-export-text.constant.js'
import type { PeriodProof, ProofKind } from '../domain/contractor-proof-export.types.js'
import {
  buildPeriodCondition,
  buildNumberRangeCondition,
  buildSearchCondition,
  buildStatusCondition,
} from './contractor-proof-stage.sql.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const REJECTED_REVIEW = 'rejected'
const CONTRACTOR_ROLES_SQL = sql`('emitter', 'recipient')`
const DAY_MS = 24 * 60 * 60 * 1000

type ExportRow = Readonly<{
  attempt: number
  company_id: string
  filter: {
    advanced?: unknown
    batch?: number
    batchSize?: number
    from: string
    numberFrom?: number
    numberTo?: number
    search?: string
    status?: string
    until: string
  }
  id: string
  max_attempts: number
  requested_by_user_id: string
  scope_kind: string
  scope_tax_ids: string[]
}>

type NoteRow = Readonly<{
  access_key: string | null
  delivered_at: Date | null
  emitter_name: string | null
  issued_at: Date | null
  recipient_address: string | null
  recipient_city: string | null
  recipient_state: string | null
  total_value: string | null
  nfe_document_id: string
  number: string
  recipient_name: string | null
  returned_at: Date | null
  series: string
}>

type ProofRow = Readonly<{
  bucket: string
  created_at: Date
  kind: ProofKind
  mime_type: string
  nfe_document_id: string
  object_key: string
}>

function rowsOf<TRow>(result: unknown): readonly TRow[] {
  return result as readonly TRow[]
}

function scopeCondition(claim: ClaimedProofExport): SQL {
  if (
    claim.scopeKind !== CONTRACTOR_PROOF_EXPORT_SCOPE_KIND.bound ||
    claim.scopeTaxIds.length === 0
  ) {
    throw new ContractorProofExportPermanentError(CONTRACTOR_PROOF_EXPORT_FAILURE.invalidScope)
  }
  const taxIds = sql.join(
    claim.scopeTaxIds.map((taxId) => sql`${taxId}`),
    sql`, `,
  )
  return sql`exists (select 1 from nfe_participants p where p.company_id = nfe_documents.company_id and p.document_id = nfe_documents.id and p.role in ${CONTRACTOR_ROLES_SQL} and p.tax_id in (${taxIds}))`
}

function visibleProofCondition(): SQL {
  return sql`exists (select 1 from trip_delivery_proofs tdp join trip_stop_events tse on tse.company_id = tdp.company_id and tse.id = tdp.stop_event_id join trip_documents proof_link on proof_link.company_id = tse.company_id and proof_link.id = tse.trip_document_id where tdp.company_id = nfe_documents.company_id and proof_link.nfe_document_id = nfe_documents.id and tdp.canhoto_review <> ${REJECTED_REVIEW})`
}

function and(conditions: readonly (SQL | undefined)[]): SQL {
  const present = conditions.filter((condition): condition is SQL => condition !== undefined)
  return sql.join(
    present.map((condition) => sql`(${condition})`),
    sql` and `,
  )
}

/** Modelo ausente é sem condição; presente e inválido derruba o pedido (nunca um PDF com notas a mais). */
function advancedCondition(raw: unknown): SQL | undefined {
  if (raw === undefined || raw === null) return undefined
  const model = parseAdvancedFilter(raw)
  if (model === null) throw new Error('invalid advanced filter')
  return buildAdvancedFilterCondition(model)
}

export function createDrizzleContractorProofExportRepository(
  database: Database,
): ContractorProofExportRepositoryPort {
  async function listNotes(params: {
    readonly claim: ClaimedProofExport
    readonly limit: number
    readonly now: Date
  }): Promise<readonly NoteRow[]> {
    const { claim } = params
    const { filter } = claim
    const where = and([
      sql`nfe_documents.company_id = ${claim.companyId}::uuid`,
      scopeCondition(claim),
      visibleProofCondition(),
      buildPeriodCondition(filter),
      filter.status === undefined ? undefined : buildStatusCondition(filter.status, params.now),
      advancedCondition(filter.advanced),
      buildNumberRangeCondition(filter.numberFrom, filter.numberTo),
      buildSearchCondition(filter.search ?? ''),
    ])
    return rowsOf<NoteRow>(
      await database.execute(sql`
        select nfe_documents.id as nfe_document_id, nfe_documents.number, nfe_documents.series,
               trip_documents.delivered_at, trip_documents.returned_at,
               nullif(btrim(coalesce(proof_recipient.legal_name, proof_recipient.trade_name)), '') as recipient_name,
               nfe_documents.access_key, nfe_documents.total_value::text as total_value, nfe_documents.issued_at,
               (select nullif(btrim(coalesce(emitter.legal_name, emitter.trade_name)), '') from nfe_participants emitter
                 where emitter.company_id = nfe_documents.company_id and emitter.document_id = nfe_documents.id
                   and emitter.role = 'emitter' order by emitter.id limit 1) as emitter_name,
               (select nullif(btrim(concat_ws(', ', nullif(btrim(concat_ws(' ', addr.street, addr.number)), ''), nullif(btrim(addr.complement), ''), nullif(btrim(addr.district), ''), nullif(btrim(addr.postal_code), ''))), '') from nfe_addresses addr
                 where addr.company_id = proof_recipient.company_id and addr.participant_id = proof_recipient.id
                 order by addr.id limit 1) as recipient_address,
               (select nullif(btrim(addr.city), '') from nfe_addresses addr
                 where addr.company_id = proof_recipient.company_id and addr.participant_id = proof_recipient.id
                 order by addr.id limit 1) as recipient_city,
               (select nullif(btrim(addr.state), '') from nfe_addresses addr
                 where addr.company_id = proof_recipient.company_id and addr.participant_id = proof_recipient.id
                 order by addr.id limit 1) as recipient_state
        from nfe_documents
        left join trip_documents on trip_documents.company_id = nfe_documents.company_id
          and trip_documents.nfe_document_id = nfe_documents.id and trip_documents.released_at is null
        left join trips on trips.company_id = trip_documents.company_id and trips.id = trip_documents.trip_id
        left join trip_stops on trip_stops.company_id = trip_documents.company_id
          and trip_stops.id = trip_documents.stop_id
        left join nfe_participants proof_recipient on proof_recipient.company_id = nfe_documents.company_id
          and proof_recipient.document_id = nfe_documents.id and proof_recipient.role = 'recipient'
        where ${where}
        order by nfe_documents.issued_at desc, nfe_documents.access_key desc
        limit ${params.limit}`),
    )
  }

  async function listDocumentProofs(params: {
    readonly companyId: string
    readonly nfeDocumentIds: readonly string[]
  }): Promise<readonly ProofRow[]> {
    if (params.nfeDocumentIds.length === 0) return []
    const ids = sql.join(
      params.nfeDocumentIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )
    return rowsOf<ProofRow>(
      await database.execute(sql`
        select tdp.kind, tdp.created_at, proof_link.nfe_document_id,
               stored.bucket, stored.object_key, stored.mime_type
        from trip_delivery_proofs tdp
        join trip_stop_events tse on tse.company_id = tdp.company_id and tse.id = tdp.stop_event_id
        join trip_documents proof_link on proof_link.company_id = tse.company_id
          and proof_link.id = tse.trip_document_id
        join stored_objects stored on stored.company_id = tdp.company_id and stored.id = tdp.object_id
        where tdp.company_id = ${params.companyId}::uuid
          and proof_link.nfe_document_id in (${ids})
          and tdp.canhoto_review <> ${REJECTED_REVIEW}
        order by tdp.created_at asc, tdp.id asc`),
    )
  }

  return {
    async claim(params) {
      const leaseUntil = new Date(params.now.getTime() + params.leaseMs)
      const rows = rowsOf<ExportRow>(
        await database.execute(sql`
          update contractor_proof_exports
          set status = ${CONTRACTOR_PROOF_EXPORT_STATUS.generating}, attempt = attempt + 1,
              claim_owner = ${params.claimOwner}, claim_expires_at = ${leaseUntil.toISOString()}::timestamptz,
              updated_at = ${params.now.toISOString()}::timestamptz
          where company_id = ${params.companyId}::uuid and id = ${params.exportId}::uuid
            and status = ${CONTRACTOR_PROOF_EXPORT_STATUS.pending}
            and attempt < max_attempts
            and (next_attempt_at is null or next_attempt_at <= ${params.now.toISOString()}::timestamptz)
          returning id, company_id, requested_by_user_id, scope_kind, scope_tax_ids, filter, attempt, max_attempts`),
      )
      const row = rows[0]
      if (row === undefined) return undefined
      return {
        attempt: row.attempt,
        companyId: row.company_id,
        filter: {
          advanced: row.filter.advanced,
          batch: row.filter.batch,
          batchSize: row.filter.batchSize,
          from: new Date(row.filter.from),
          numberFrom: row.filter.numberFrom,
          numberTo: row.filter.numberTo,
          search: row.filter.search,
          status: row.filter.status,
          until: new Date(row.filter.until),
        },
        id: row.id,
        maxAttempts: row.max_attempts,
        requestedByUserId: row.requested_by_user_id,
        scopeKind: row.scope_kind,
        scopeTaxIds: row.scope_tax_ids,
      }
    },

    async findExporterName({ userId }) {
      const rows = rowsOf<{ name: string }>(
        await database.execute(
          sql`select name from identity_user_profiles where user_id = ${userId}::uuid limit 1`,
        ),
      )
      return rows[0]?.name
    },

    async findLetterhead({ companyId }) {
      const profile = rowsOf<{ cnpj: string; legal_name: string }>(
        await database.execute(
          sql`select cnpj, legal_name from company_fiscal_profiles where company_id = ${companyId}::uuid limit 1`,
        ),
      )[0]
      const logo = rowsOf<{ content_base64: string }>(
        await database.execute(
          sql`select content_base64 from company_logos where company_id = ${companyId}::uuid limit 1`,
        ),
      )[0]
      const contacts = rowsOf<{
        is_whatsapp: boolean
        kind: string
        label: string
        value: string
      }>(
        await database.execute(
          sql`select kind, value, label, is_whatsapp from company_contacts where company_id = ${companyId}::uuid order by position asc, created_at asc limit 12`,
        ),
      )
      return {
        contactLine: buildContactLine(
          contacts.map((contact) => ({
            isWhatsapp: contact.is_whatsapp,
            kind: contact.kind,
            label: contact.label,
            value: contact.value,
          })),
        ),
        legalName: profile?.legal_name ?? PROOF_REPORT_TEXT.unknownCarrier,
        logoBytes: logo === undefined ? undefined : Buffer.from(logo.content_base64, 'base64'),
        taxLine: profile === undefined ? '' : `CNPJ ${profile.cnpj}`,
      }
    },

    async listProofs(params) {
      const { batch, batchSize } = params.claim.filter
      const isBatch = batch !== undefined && batchSize !== undefined
      // Com lote, a lista inteira é ordenada (a mesma que a API planejou) e só a fatia do lote segue.
      const notes = await listNotes(
        isBatch ? { ...params, limit: CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES } : params,
      )
      const records = await listDocumentProofs({
        companyId: params.claim.companyId,
        nfeDocumentIds: notes.map((note) => note.nfe_document_id),
      })
      const recordsByNote = new Map<string, ProofRow[]>()
      for (const record of records) {
        const group = recordsByNote.get(record.nfe_document_id) ?? []
        group.push(record)
        recordsByNote.set(record.nfe_document_id, group)
      }
      const ordered = notes.flatMap((note) =>
        (recordsByNote.get(note.nfe_document_id) ?? []).map(
          (record): PeriodProof => ({
            createdAt: new Date(record.created_at),
            kind: record.kind,
            nfeDocumentId: note.nfe_document_id,
            note: {
              accessKey: note.access_key,
              deliveredAt: note.delivered_at === null ? null : new Date(note.delivered_at),
              emitterName: note.emitter_name,
              issuedAt: note.issued_at === null ? null : new Date(note.issued_at),
              recipientAddress: note.recipient_address,
              recipientCity: note.recipient_city,
              recipientState: note.recipient_state,
              totalValue: note.total_value,
              nfeDocumentId: note.nfe_document_id,
              number: note.number,
              recipientName: note.recipient_name,
              returnedAt: note.returned_at === null ? null : new Date(note.returned_at),
              series: note.series,
            },
            original: {
              bucket: record.bucket,
              mimeType: record.mime_type,
              objectKey: record.object_key,
            },
          }),
        ),
      )
      return sliceProofBatch(ordered, params.claim.filter, params.limit)
    },

    async markFailed(params) {
      await database.execute(sql`
        update contractor_proof_exports
        set status = ${CONTRACTOR_PROOF_EXPORT_STATUS.failed}, failure_code = ${params.failureCode},
            claim_owner = null, claim_expires_at = null, next_attempt_at = null,
            updated_at = ${params.now.toISOString()}::timestamptz
        where company_id = ${params.companyId}::uuid and id = ${params.exportId}::uuid
          and status = ${CONTRACTOR_PROOF_EXPORT_STATUS.generating} and claim_owner = ${params.claimOwner}`)
    },

    async markReady(params) {
      const expiresAt = new Date(
        params.now.getTime() + CONTRACTOR_PROOF_EXPORT_RETENTION_DAYS * DAY_MS,
      )
      await database.execute(sql`
        update contractor_proof_exports
        set status = ${CONTRACTOR_PROOF_EXPORT_STATUS.ready}, object_key = ${params.objectKey},
            size_bytes = ${params.sizeBytes}, ready_at = ${params.now.toISOString()}::timestamptz,
            expires_at = ${expiresAt.toISOString()}::timestamptz, failure_code = null,
            claim_owner = null, claim_expires_at = null, next_attempt_at = null,
            updated_at = ${params.now.toISOString()}::timestamptz
        where company_id = ${params.companyId}::uuid and id = ${params.exportId}::uuid
          and status = ${CONTRACTOR_PROOF_EXPORT_STATUS.generating} and claim_owner = ${params.claimOwner}`)
    },

    async scheduleRetry(params) {
      await database.transaction(async (transaction) => {
        const updated = rowsOf<{ id: string }>(
          await transaction.execute(sql`
            update contractor_proof_exports
            set status = ${CONTRACTOR_PROOF_EXPORT_STATUS.pending}, claim_owner = null,
                claim_expires_at = null, next_attempt_at = ${params.nextAttemptAt.toISOString()}::timestamptz,
                updated_at = ${params.now.toISOString()}::timestamptz
            where company_id = ${params.companyId}::uuid and id = ${params.exportId}::uuid
              and status = ${CONTRACTOR_PROOF_EXPORT_STATUS.generating} and claim_owner = ${params.claimOwner}
            returning id`),
        )
        if (updated.length === 0) return
        await transaction.execute(sql`
          insert into contractor_proof_export_outbox
            (id, event_id, company_id, export_id, event_type, event_version, correlation_id, payload,
             attempt, next_attempt_at, created_at, updated_at)
          values (gen_random_uuid(), gen_random_uuid(), ${params.companyId}::uuid, ${params.exportId}::uuid,
            ${CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT.requested}, 1, ${params.correlationId},
            jsonb_build_object('companyId', ${params.companyId}::text, 'exportId', ${params.exportId}::text),
            0, ${params.nextAttemptAt.toISOString()}::timestamptz,
            ${params.now.toISOString()}::timestamptz, ${params.now.toISOString()}::timestamptz)`)
      })
    },
  }
}
