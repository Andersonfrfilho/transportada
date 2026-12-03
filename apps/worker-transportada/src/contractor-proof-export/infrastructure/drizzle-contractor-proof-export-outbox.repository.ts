/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (ADR-0007): reivindica e marca os eventos de `contractor_proof_export_outbox`, no molde
 * do relay da prévia de carga. O evento de nova tentativa só fica devido depois do `next_attempt_at`.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, eq, inArray, isNull, lte, or } from 'drizzle-orm'

import { contractorProofExportOutbox } from '../../database/contractor-proof-export.schema.js'
import {
  CONTRACTOR_PROOF_EXPORT_EVENT_TYPE,
  contractorProofExportEnvelopeV1Schema,
  type ContractorProofExportEnvelopeV1,
} from '../../messaging/contractor-proof-export-envelope.schema.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']
type OutboxRow = typeof contractorProofExportOutbox.$inferSelect

export type ContractorProofExportOutboxClaimedEntry = {
  readonly claimOwner: string
  readonly envelope: ContractorProofExportEnvelopeV1
}

/** A linha vira o envelope validado: payload que não fecha com o schema não atravessa o broker. */
function toEnvelope(row: OutboxRow): ContractorProofExportEnvelopeV1 {
  return contractorProofExportEnvelopeV1Schema.parse({
    companyId: row.companyId,
    correlationId: row.correlationId,
    eventId: row.eventId,
    occurredAt: row.createdAt.toISOString(),
    payload: { exportId: row.exportId },
    type: CONTRACTOR_PROOF_EXPORT_EVENT_TYPE.REQUESTED,
    version: 1,
  })
}

export class DrizzleContractorProofExportOutboxRepository {
  readonly #database: Database

  constructor(database: Database) {
    this.#database = database
  }

  async claimDueEntries(params: {
    readonly claimOwner: string
    readonly leaseMs: number
    readonly limit: number
    readonly now: Date
  }): Promise<readonly ContractorProofExportOutboxClaimedEntry[]> {
    return this.#database.transaction(async (transaction) => {
      const rows = await transaction
        .select()
        .from(contractorProofExportOutbox)
        .where(
          and(
            isNull(contractorProofExportOutbox.publishedAt),
            lte(contractorProofExportOutbox.nextAttemptAt, params.now),
            or(
              isNull(contractorProofExportOutbox.claimOwner),
              lte(contractorProofExportOutbox.claimExpiresAt, params.now),
            ),
          ),
        )
        .orderBy(
          asc(contractorProofExportOutbox.nextAttemptAt),
          asc(contractorProofExportOutbox.id),
        )
        .limit(params.limit)
        .for('update', { skipLocked: true })
      if (rows.length === 0) return []
      await transaction
        .update(contractorProofExportOutbox)
        .set({
          claimExpiresAt: new Date(params.now.getTime() + params.leaseMs),
          claimOwner: params.claimOwner,
          updatedAt: params.now,
        })
        .where(
          inArray(
            contractorProofExportOutbox.id,
            rows.map((row) => row.id),
          ),
        )
      return rows.map((row) => ({ claimOwner: params.claimOwner, envelope: toEnvelope(row) }))
    })
  }

  async markPublished(params: {
    readonly claimOwner: string
    readonly companyId: string
    readonly eventId: string
    readonly publishedAt: Date
  }): Promise<void> {
    await this.#database
      .update(contractorProofExportOutbox)
      .set({
        claimExpiresAt: null,
        claimOwner: null,
        publishedAt: params.publishedAt,
        updatedAt: params.publishedAt,
      })
      .where(
        and(
          eq(contractorProofExportOutbox.companyId, params.companyId),
          eq(contractorProofExportOutbox.eventId, params.eventId),
          eq(contractorProofExportOutbox.claimOwner, params.claimOwner),
          isNull(contractorProofExportOutbox.publishedAt),
        ),
      )
  }
}
