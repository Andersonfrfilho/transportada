/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (`code-standart.md` §18.6): a recuperação automática do trilho de PDFs do portal — retoma
 * o pedido travado (claim vencido), reacorda o `pending` cuja mensagem se perdeu e expira o arquivo
 * pronto vencido. Uma instância por vez: trava advisory consultiva na transação.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import {
  CONTRACTOR_PROOF_EXPORT_FAILURE,
  CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT,
  CONTRACTOR_PROOF_EXPORT_STALE_PENDING_MS,
  CONTRACTOR_PROOF_EXPORT_STATUS,
} from '../../shared/contractor-proof-export.constant.js'
import { listProofExportAttemptKeys } from '../domain/contractor-proof-export-object-key.policy.js'
import type {
  ContractorProofExportSweepPort,
  ContractorProofExportSweepResult,
} from '../application/contractor-proof-export-sweep.port.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const SWEEP_LOCK_KEY = 'contractor-proof-export-sweep'
const SWEEP_CORRELATION_ID = 'contractor-proof-export-sweep'

function rowsOf<TRow>(result: unknown): readonly TRow[] {
  return result as readonly TRow[]
}

/** O pedido `failed` pode ter deixado PDF de tentativa que subiu e não foi registrada; a limpeza roda por 1 h. */
const FAILED_PURGE_WINDOW_MS = 60 * 60 * 1000

async function deleteAll(
  deleteObject: (input: { readonly key: string }) => Promise<void>,
  keys: Iterable<string>,
): Promise<boolean> {
  try {
    await Promise.all([...keys].map((key) => deleteObject({ key })))
    return true
  } catch {
    return false
  }
}

async function purgeFailedExportObjects(
  transaction: Pick<Database, 'execute'>,
  params: {
    readonly deleteObject: (input: { readonly key: string }) => Promise<void>
    readonly now: Date
  },
  nowIso: string,
): Promise<void> {
  const since = new Date(params.now.getTime() - FAILED_PURGE_WINDOW_MS).toISOString()
  const failed = rowsOf<{ attempt: number; company_id: string; id: string }>(
    await transaction.execute(sql`
      select id, company_id, attempt from contractor_proof_exports
      where status = ${CONTRACTOR_PROOF_EXPORT_STATUS.failed}
        and updated_at >= ${since}::timestamptz and updated_at <= ${nowIso}::timestamptz
      order by updated_at limit 100`),
  )
  await Promise.all(
    failed.map((row) =>
      deleteAll(
        params.deleteObject,
        listProofExportAttemptKeys({
          attempt: row.attempt,
          companyId: row.company_id,
          exportId: row.id,
        }),
      ),
    ),
  )
}

export function createDrizzleContractorProofExportSweepRepository(
  database: Database,
): ContractorProofExportSweepPort {
  return {
    async sweep(params) {
      const nowIso = params.now.toISOString()
      const staleCut = new Date(params.now.getTime() - CONTRACTOR_PROOF_EXPORT_STALE_PENDING_MS)
      return database.transaction(
        async (transaction): Promise<ContractorProofExportSweepResult> => {
          const [lock] = rowsOf<{ acquired: boolean }>(
            await transaction.execute(
              sql`select pg_try_advisory_xact_lock(hashtextextended(${SWEEP_LOCK_KEY}, 0)) as acquired`,
            ),
          )
          if (lock?.acquired !== true) return { abandoned: 0, expired: 0, requeued: 0, resumed: 0 }

          const recovered = rowsOf<{ status: string }>(
            await transaction.execute(sql`
            with stale as (
              update contractor_proof_exports
              set status = case when attempt >= max_attempts then ${CONTRACTOR_PROOF_EXPORT_STATUS.failed} else ${CONTRACTOR_PROOF_EXPORT_STATUS.pending} end,
                  failure_code = case when attempt >= max_attempts then ${CONTRACTOR_PROOF_EXPORT_FAILURE.abandoned} else null end,
                  next_attempt_at = case when attempt >= max_attempts then null else ${nowIso}::timestamptz end,
                  claim_owner = null, claim_expires_at = null, updated_at = ${nowIso}::timestamptz
              where status = ${CONTRACTOR_PROOF_EXPORT_STATUS.generating}
                and claim_expires_at < ${nowIso}::timestamptz
              returning id, company_id, status
            ), queued as (
              insert into contractor_proof_export_outbox
                (id, event_id, company_id, export_id, event_type, event_version, correlation_id, payload,
                 attempt, next_attempt_at, created_at, updated_at)
              select gen_random_uuid(), gen_random_uuid(), company_id, id,
                     ${CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT.requested}, 1, ${SWEEP_CORRELATION_ID},
                     jsonb_build_object('companyId', company_id, 'exportId', id), 0,
                     ${nowIso}::timestamptz, ${nowIso}::timestamptz, ${nowIso}::timestamptz
              from stale where status = ${CONTRACTOR_PROOF_EXPORT_STATUS.pending}
            )
            select status from stale`),
          )

          const requeued = rowsOf<{ id: string }>(
            await transaction.execute(sql`
            with lost as (
              update contractor_proof_exports e
              set updated_at = ${nowIso}::timestamptz
              where e.status = ${CONTRACTOR_PROOF_EXPORT_STATUS.pending}
                and e.updated_at < ${staleCut.toISOString()}::timestamptz
                and (e.next_attempt_at is null or e.next_attempt_at <= ${nowIso}::timestamptz)
                and not exists (
                  select 1 from contractor_proof_export_outbox o
                  where o.company_id = e.company_id and o.export_id = e.id and o.published_at is null)
              returning e.id, e.company_id
            ), queued as (
              insert into contractor_proof_export_outbox
                (id, event_id, company_id, export_id, event_type, event_version, correlation_id, payload,
                 attempt, next_attempt_at, created_at, updated_at)
              select gen_random_uuid(), gen_random_uuid(), company_id, id,
                     ${CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT.requested}, 1, ${SWEEP_CORRELATION_ID},
                     jsonb_build_object('companyId', company_id, 'exportId', id), 0,
                     ${nowIso}::timestamptz, ${nowIso}::timestamptz, ${nowIso}::timestamptz
              from lost
            )
            select id from lost`),
          )

          const due = rowsOf<{
            attempt: number
            company_id: string
            id: string
            object_key: string
          }>(
            await transaction.execute(sql`
            select id, company_id, object_key, attempt from contractor_proof_exports
            where status = ${CONTRACTOR_PROOF_EXPORT_STATUS.ready}
              and expires_at < ${nowIso}::timestamptz
            order by expires_at limit ${params.batchSize}`),
          )
          let expired = 0
          for (const row of due) {
            const keys = new Set([
              row.object_key,
              ...listProofExportAttemptKeys({
                attempt: row.attempt,
                companyId: row.company_id,
                exportId: row.id,
              }),
            ])
            if (!(await deleteAll(params.deleteObject, keys))) continue
            await transaction.execute(sql`
            update contractor_proof_exports
            set status = ${CONTRACTOR_PROOF_EXPORT_STATUS.expired}, updated_at = ${nowIso}::timestamptz
            where company_id = ${row.company_id}::uuid and id = ${row.id}::uuid
              and status = ${CONTRACTOR_PROOF_EXPORT_STATUS.ready}`)
            expired += 1
          }

          await purgeFailedExportObjects(transaction, params, nowIso)

          const abandoned = recovered.filter(
            (row) => row.status === CONTRACTOR_PROOF_EXPORT_STATUS.failed,
          ).length
          return {
            abandoned,
            expired,
            requeued: requeued.length,
            resumed: recovered.length - abandoned,
          }
        },
      )
    },
  }
}
