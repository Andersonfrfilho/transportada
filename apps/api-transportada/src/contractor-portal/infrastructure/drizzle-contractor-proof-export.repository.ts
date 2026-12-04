/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (ADR-0119): pedidos de PDF de comprovantes. Pedido e outbox gravam na mesma transação; todo acesso
 * leva `company_id` e, quando é do portal, `requested_by_user_id` — o `id` sozinho nunca basta.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, desc, eq, getTableColumns, gte, ilike, inArray, lt, or, sql } from 'drizzle-orm'

import {
  auditLogs,
  contractorProofExportOutbox,
  contractorProofExports,
} from '../../database/database.schema.js'
import {
  CONTRACTOR_PROOF_EXPORT_ACTIVE_STATUSES,
  CONTRACTOR_PROOF_EXPORT_MAX_ATTEMPTS,
  CONTRACTOR_PROOF_EXPORT_MAX_IN_FLIGHT_PER_USER,
  CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT,
  CONTRACTOR_PROOF_EXPORT_SCOPE_KIND,
  CONTRACTOR_PROOF_EXPORT_STATUS,
} from '../../shared/contractor-proof-export.constant.js'
import { ContractorProofExportInFlightLimitError } from '../domain/contractor-portal.error.js'
import { escapeLike } from '../../trips/infrastructure/trip-report-document-filters.query.js'
import type {
  ContractorProofExportAdminRecord,
  ContractorProofExportFilter,
  ContractorProofExportRecord,
  ContractorProofExportRepositoryPort,
  ContractorProofExportRetryItem,
  RequestContractorProofExportRecordParams,
} from '../application/contractor-proof-export.types.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]
type ExportRow = typeof contractorProofExports.$inferSelect

const AUDIT_ENTITY = 'contractor_proof_export'
const AUDIT_ACTION_RETRY = 'contractor_proof_export.retry'
const AUDIT_ACTION_RETRY_BULK = 'contractor_proof_export.retry.bulk'
const ACTIVE_STATUS_SQL = sql`${contractorProofExports.status} in (${sql.join(
  CONTRACTOR_PROOF_EXPORT_ACTIVE_STATUSES.map((status) => sql`${status}`),
  sql`, `,
)})`

/** Texto puro com alias: o drizzle tira o prefixo da tabela das colunas do `select`, e a subconsulta ficaria ambígua. */
const REQUESTER_NAME_SQL = sql<string | null>`(
  select profile.name from identity_user_profiles profile
  where profile.user_id = contractor_proof_exports.requested_by_user_id limit 1
)`
const CONTRACTOR_NAMES_SQL = sql<string | null>`(
  select string_agg(client.display_name, ', ' order by client.display_name)
    filter (where client.display_name <> '')
  from contractor_portal_bindings binding
  inner join contractors client
    on client.id = binding.contractor_id and client.company_id = binding.company_id
  where binding.membership_id = contractor_proof_exports.membership_id
    and binding.company_id = contractor_proof_exports.company_id
)`

function toRecord(row: ExportRow): ContractorProofExportRecord {
  return {
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    failureCode: row.failureCode,
    filter: row.filter as ContractorProofExportFilter,
    id: row.id,
    objectKey: row.objectKey,
    proofCount: row.proofCount,
    readyAt: row.readyAt,
    requestedByUserId: row.requestedByUserId,
    scopeKind: row.scopeKind,
    scopeSignature: row.scopeSignature,
    scopeTaxIds: row.scopeTaxIds,
    status: row.status,
  }
}

type InsertParams = RequestContractorProofExportRecordParams & {
  readonly filter: ContractorProofExportFilter
}

/** Insere pedido + outbox; `undefined` quando a chave ativa já está ocupada (índice único parcial). */
async function insertWithOutbox(
  transaction: Transaction,
  params: InsertParams,
): Promise<ExportRow | undefined> {
  const [row] = await transaction
    .insert(contractorProofExports)
    .values({
      companyId: params.companyId,
      createdAt: params.now,
      filter: params.filter,
      id: params.newId,
      idempotencyKey: params.idempotencyKey,
      maxAttempts: CONTRACTOR_PROOF_EXPORT_MAX_ATTEMPTS,
      membershipId: params.membershipId,
      proofCount: params.proofCount,
      requestedByUserId: params.userId,
      scopeKind: CONTRACTOR_PROOF_EXPORT_SCOPE_KIND.bound,
      scopeSignature: params.scopeSignature,
      scopeTaxIds: [...params.scopeTaxIds],
      status: CONTRACTOR_PROOF_EXPORT_STATUS.pending,
      updatedAt: params.now,
    })
    .onConflictDoNothing({
      target: [contractorProofExports.companyId, contractorProofExports.idempotencyKey],
      where: ACTIVE_STATUS_SQL,
    })
    .returning()
  if (row === undefined) return undefined
  await transaction.insert(contractorProofExportOutbox).values({
    companyId: params.companyId,
    correlationId: params.correlationId,
    eventType: CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT.requested,
    exportId: row.id,
    nextAttemptAt: params.now,
    payload: { companyId: params.companyId, exportId: row.id },
  })
  return row
}

async function countInFlight(
  transaction: Transaction,
  params: Pick<InsertParams, 'companyId' | 'userId'>,
): Promise<number> {
  const [row] = await transaction
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(contractorProofExports)
    .where(
      and(
        eq(contractorProofExports.companyId, params.companyId),
        eq(contractorProofExports.requestedByUserId, params.userId),
        inArray(contractorProofExports.status, [
          CONTRACTOR_PROOF_EXPORT_STATUS.pending,
          CONTRACTOR_PROOF_EXPORT_STATUS.generating,
        ]),
      ),
    )
  return row?.total ?? 0
}

async function writeAudit(
  transaction: Transaction,
  params: {
    readonly action: string
    readonly actorUserId: string
    readonly companyId: string
    readonly correlationId: string
    readonly exportId: string
    readonly newExportId: string
    readonly permission: string
  },
): Promise<void> {
  await transaction.insert(auditLogs).values({
    action: params.action,
    actorUserId: params.actorUserId,
    companyId: params.companyId,
    correlationId: params.correlationId,
    entityId: params.exportId,
    entityType: AUDIT_ENTITY,
    permission: params.permission,
    targetId: params.newExportId,
    targetType: AUDIT_ENTITY,
  })
}

export class DrizzleContractorProofExportRepository implements ContractorProofExportRepositoryPort {
  public constructor(private readonly database: Database) {}

  public async request(
    params: RequestContractorProofExportRecordParams,
  ): Promise<{ readonly created: boolean; readonly record: ContractorProofExportRecord }> {
    return this.database.transaction(async (transaction) => {
      const inserted = await insertWithOutbox(transaction, params)
      if (inserted !== undefined) {
        // Depois do insert: o pedido repetido (chave ativa) devolve o existente sem passar por aqui; estourar desfaz o insert.
        if (
          (await countInFlight(transaction, params)) >
          CONTRACTOR_PROOF_EXPORT_MAX_IN_FLIGHT_PER_USER
        ) {
          throw new ContractorProofExportInFlightLimitError()
        }
        return { created: true, record: toRecord(inserted) }
      }
      const [existing] = await transaction
        .select()
        .from(contractorProofExports)
        .where(
          and(
            eq(contractorProofExports.companyId, params.companyId),
            eq(contractorProofExports.idempotencyKey, params.idempotencyKey),
            ACTIVE_STATUS_SQL,
          ),
        )
        .limit(1)
      if (existing === undefined) throw new Error('contractor proof export idempotency lost')
      return { created: false, record: toRecord(existing) }
    })
  }

  public async findForUser(params: {
    readonly companyId: string
    readonly id: string
    readonly userId: string
  }): Promise<ContractorProofExportRecord | null> {
    const [row] = await this.database
      .select()
      .from(contractorProofExports)
      .where(
        and(
          eq(contractorProofExports.companyId, params.companyId),
          eq(contractorProofExports.id, params.id),
          eq(contractorProofExports.requestedByUserId, params.userId),
        ),
      )
      .limit(1)
    return row === undefined ? null : toRecord(row)
  }

  public async listForUser(params: {
    readonly companyId: string
    readonly limit: number
    readonly userId: string
  }): Promise<readonly ContractorProofExportRecord[]> {
    const rows = await this.database
      .select()
      .from(contractorProofExports)
      .where(
        and(
          eq(contractorProofExports.companyId, params.companyId),
          eq(contractorProofExports.requestedByUserId, params.userId),
        ),
      )
      .orderBy(desc(contractorProofExports.createdAt), desc(contractorProofExports.id))
      .limit(params.limit)
    return rows.map(toRecord)
  }

  public async listForCompany(
    params: Parameters<ContractorProofExportRepositoryPort['listForCompany']>[0],
  ): ReturnType<ContractorProofExportRepositoryPort['listForCompany']> {
    const pattern = params.search === undefined ? undefined : `%${escapeLike(params.search)}%`
    const where = and(
      eq(contractorProofExports.companyId, params.companyId),
      params.status === undefined ? undefined : eq(contractorProofExports.status, params.status),
      params.from === undefined ? undefined : gte(contractorProofExports.createdAt, params.from),
      params.until === undefined ? undefined : lt(contractorProofExports.createdAt, params.until),
      pattern === undefined
        ? undefined
        : or(ilike(REQUESTER_NAME_SQL, pattern), ilike(CONTRACTOR_NAMES_SQL, pattern)),
    )
    const [rows, [counted]] = await Promise.all([
      this.database
        .select({
          contractorNames: CONTRACTOR_NAMES_SQL.as('contractor_names'),
          exportRow: getTableColumns(contractorProofExports),
          requesterName: REQUESTER_NAME_SQL.as('requester_name'),
        })
        .from(contractorProofExports)
        .where(where)
        .orderBy(desc(contractorProofExports.createdAt), desc(contractorProofExports.id))
        .limit(params.perPage)
        .offset((params.page - 1) * params.perPage),
      this.database
        .select({ total: sql<number>`count(*)::int` })
        .from(contractorProofExports)
        .where(where),
    ])
    return {
      rows: rows.map(
        (row): ContractorProofExportAdminRecord => ({
          ...toRecord(row.exportRow),
          contractorNames: row.contractorNames,
          requesterName: row.requesterName,
        }),
      ),
      total: counted?.total ?? 0,
    }
  }

  public async retryMany(
    params: Parameters<ContractorProofExportRepositoryPort['retryMany']>[0],
  ): Promise<readonly ContractorProofExportRetryItem[]> {
    return this.database.transaction(async (transaction) => {
      const rows = await transaction
        .select()
        .from(contractorProofExports)
        .where(
          and(
            eq(contractorProofExports.companyId, params.companyId),
            inArray(contractorProofExports.id, [...params.ids]),
          ),
        )
      const byId = new Map(rows.map((row) => [row.id, row]))
      const items: ContractorProofExportRetryItem[] = []
      for (const [index, id] of params.ids.entries()) {
        const row = byId.get(id)
        const newId = params.newIds[index] ?? ''
        if (row === undefined) {
          items.push({ id, newId: null, outcome: 'not_found' })
          continue
        }
        items.push(await this.requeue(transaction, { newId, params, row }))
      }
      return items
    })
  }

  private async requeue(
    transaction: Transaction,
    input: {
      readonly newId: string
      readonly params: Parameters<ContractorProofExportRepositoryPort['retryMany']>[0]
      readonly row: ExportRow
    },
  ): Promise<ContractorProofExportRetryItem> {
    const { newId, params, row } = input
    const isRetryable =
      row.status === CONTRACTOR_PROOF_EXPORT_STATUS.failed ||
      row.status === CONTRACTOR_PROOF_EXPORT_STATUS.expired
    if (!isRetryable) return { id: row.id, newId: null, outcome: 'not_retryable' }
    const inserted = await insertWithOutbox(transaction, {
      companyId: row.companyId,
      correlationId: params.correlationId,
      filter: row.filter as ContractorProofExportFilter,
      idempotencyKey: row.idempotencyKey,
      membershipId: row.membershipId,
      newId,
      now: params.now,
      proofCount: row.proofCount,
      scopeSignature: row.scopeSignature,
      scopeTaxIds: row.scopeTaxIds,
      userId: row.requestedByUserId,
    })
    if (inserted === undefined) return { id: row.id, newId: null, outcome: 'not_retryable' }
    await writeAudit(transaction, {
      action: AUDIT_ACTION_RETRY_BULK,
      actorUserId: params.actorUserId,
      companyId: params.companyId,
      correlationId: params.correlationId,
      exportId: row.id,
      newExportId: inserted.id,
      permission: 'settings.manage',
    })
    return { id: row.id, newId: inserted.id, outcome: 'requeued' }
  }

  public async auditRetry(
    params: Parameters<ContractorProofExportRepositoryPort['auditRetry']>[0],
  ): Promise<void> {
    await this.database.transaction((transaction) =>
      writeAudit(transaction, {
        ...params,
        action: AUDIT_ACTION_RETRY,
        permission: 'deliveries.track',
      }),
    )
  }
}
