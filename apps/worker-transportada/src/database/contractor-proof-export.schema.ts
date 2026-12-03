/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * ⚠️ Cópia por valor de `contractor_proof_exports` e `contractor_proof_export_outbox`
 * (`api-transportada/src/database/contractor-proof-export.schema.ts`). Só colunas: CHECK, FK e índices
 * são da migration. Paridade cobrada por `test/contractor-proof-export-parity.contract.ts`.
 */
import {
  bigint,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import type {
  ContractorProofExportOutboxEvent,
  ContractorProofExportScopeKind,
  ContractorProofExportStatus,
} from '../shared/contractor-proof-export.constant.js'

const withTimezone = { withTimezone: true } as const

export const contractorProofExports = pgTable('contractor_proof_exports', {
  id: uuid().primaryKey(),
  companyId: uuid('company_id').notNull(),
  requestedByUserId: uuid('requested_by_user_id').notNull(),
  membershipId: uuid('membership_id').notNull(),
  scopeKind: varchar('scope_kind', { length: 16 })
    .$type<ContractorProofExportScopeKind>()
    .notNull(),
  scopeTaxIds: text('scope_tax_ids').array().notNull(),
  scopeSignature: varchar('scope_signature', { length: 64 }).notNull(),
  filter: jsonb().$type<Readonly<Record<string, unknown>>>().notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 64 }).notNull(),
  status: varchar({ length: 16 }).$type<ContractorProofExportStatus>().notNull(),
  proofCount: integer('proof_count').notNull(),
  attempt: integer().notNull(),
  maxAttempts: integer('max_attempts').notNull(),
  nextAttemptAt: timestamp('next_attempt_at', withTimezone),
  failureCode: varchar('failure_code', { length: 64 }),
  objectKey: text('object_key'),
  sizeBytes: bigint('size_bytes', { mode: 'number' }),
  claimOwner: text('claim_owner'),
  claimExpiresAt: timestamp('claim_expires_at', withTimezone),
  readyAt: timestamp('ready_at', withTimezone),
  expiresAt: timestamp('expires_at', withTimezone),
  createdAt: timestamp('created_at', withTimezone).notNull(),
  updatedAt: timestamp('updated_at', withTimezone).notNull(),
})

export const contractorProofExportOutbox = pgTable('contractor_proof_export_outbox', {
  id: uuid().primaryKey(),
  eventId: uuid('event_id').notNull(),
  companyId: uuid('company_id').notNull(),
  exportId: uuid('export_id').notNull(),
  eventType: varchar('event_type', { length: 40 })
    .$type<ContractorProofExportOutboxEvent>()
    .notNull(),
  eventVersion: bigint('event_version', { mode: 'bigint' }).notNull(),
  correlationId: text('correlation_id').notNull(),
  payload: jsonb().$type<Readonly<Record<string, unknown>>>().notNull(),
  attempt: bigint({ mode: 'bigint' }).notNull(),
  claimOwner: text('claim_owner'),
  claimExpiresAt: timestamp('claim_expires_at', withTimezone),
  nextAttemptAt: timestamp('next_attempt_at', withTimezone).notNull(),
  publishedAt: timestamp('published_at', withTimezone),
  createdAt: timestamp('created_at', withTimezone).notNull(),
  updatedAt: timestamp('updated_at', withTimezone).notNull(),
})
