/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import {
  CONTRACTOR_PROOF_EXPORT_ACTIVE_STATUSES,
  CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENTS,
  CONTRACTOR_PROOF_EXPORT_SCOPE_KINDS,
  CONTRACTOR_PROOF_EXPORT_STATUS,
  CONTRACTOR_PROOF_EXPORT_STATUSES,
  type ContractorProofExportOutboxEvent,
  type ContractorProofExportScopeKind,
  type ContractorProofExportStatus,
} from '../shared/contractor-proof-export.constant.js'
import { companies, userCompanyMemberships } from './identity.schema.js'
import { inList } from './schema-check.constant.js'

const raw = (value: string): ReturnType<typeof sql.raw> => sql.raw(value)
const withTimezone = { withTimezone: true } as const

/**
 * Spec 354 D1 (ADR-0119): o pedido de PDF de comprovantes do portal e o seu estado. O worker gera o
 * arquivo; o portal consulta e baixa por link assinado. `scope_tax_ids` é o recorte **no momento do
 * pedido** (o worker não resolve vínculo) e `scope_signature` deixa o link morrer se o vínculo mudar.
 *
 * `idempotency_key` = sha-256 de empresa + usuário + assinatura + filtro normalizado; só os estados
 * ativos a ocupam, então `failed` e `expired` abrem espaço para "gerar de novo".
 */
export const contractorProofExports = pgTable(
  'contractor_proof_exports',
  {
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
    status: varchar({ length: 16 })
      .$type<ContractorProofExportStatus>()
      .notNull()
      .default(CONTRACTOR_PROOF_EXPORT_STATUS.pending),
    proofCount: integer('proof_count').notNull(),
    attempt: integer().notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    nextAttemptAt: timestamp('next_attempt_at', withTimezone),
    failureCode: varchar('failure_code', { length: 64 }),
    objectKey: text('object_key'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    claimOwner: text('claim_owner'),
    claimExpiresAt: timestamp('claim_expires_at', withTimezone),
    readyAt: timestamp('ready_at', withTimezone),
    expiresAt: timestamp('expires_at', withTimezone),
    createdAt: timestamp('created_at', withTimezone).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', withTimezone).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'contractor_proof_exports_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.membershipId, table.companyId],
      foreignColumns: [userCompanyMemberships.id, userCompanyMemberships.companyId],
      name: 'contractor_proof_exports_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('contractor_proof_exports_company_id_unique').on(table.companyId, table.id),
    uniqueIndex('contractor_proof_exports_active_idempotency_idx')
      .on(table.companyId, table.idempotencyKey)
      .where(sql`${table.status} in (${raw(inList(CONTRACTOR_PROOF_EXPORT_ACTIVE_STATUSES))})`),
    index('contractor_proof_exports_user_idx').on(
      table.companyId,
      table.requestedByUserId,
      table.createdAt,
    ),
    index('contractor_proof_exports_company_status_idx').on(
      table.companyId,
      table.status,
      table.createdAt,
    ),
    index('contractor_proof_exports_recovery_idx')
      .on(table.status, table.claimExpiresAt)
      .where(sql`${table.status} in ('pending', 'generating')`),
    check(
      'contractor_proof_exports_status_check',
      sql`${table.status} in (${raw(inList(CONTRACTOR_PROOF_EXPORT_STATUSES))})`,
    ),
    check(
      'contractor_proof_exports_scope_kind_check',
      sql`${table.scopeKind} in (${raw(inList(CONTRACTOR_PROOF_EXPORT_SCOPE_KINDS))})`,
    ),
    check(
      'contractor_proof_exports_scope_check',
      sql`(${table.scopeKind} = 'all') = (cardinality(${table.scopeTaxIds}) = 0)`,
    ),
    check('contractor_proof_exports_proof_count_check', sql`${table.proofCount} > 0`),
    check(
      'contractor_proof_exports_attempt_check',
      sql`${table.attempt} >= 0 and ${table.maxAttempts} > 0 and ${table.attempt} <= ${table.maxAttempts}`,
    ),
    check(
      'contractor_proof_exports_ready_check',
      sql`(${table.status} in ('ready', 'expired')) = (${table.readyAt} is not null and ${table.expiresAt} is not null)`,
    ),
    check(
      'contractor_proof_exports_ready_object_check',
      sql`${table.status} <> 'ready' or (${table.objectKey} is not null and ${table.sizeBytes} is not null)`,
    ),
    check(
      'contractor_proof_exports_failure_check',
      sql`(${table.status} = 'failed') = (${table.failureCode} is not null)`,
    ),
    check(
      'contractor_proof_exports_claim_check',
      sql`(${table.claimOwner} is null) = (${table.claimExpiresAt} is null)`,
    ),
  ],
)

/** Mesmo desenho dos outbox do repositório; o payload leva só `{ exportId, companyId }` (`security.md` §6). */
export const contractorProofExportOutbox = pgTable(
  'contractor_proof_export_outbox',
  {
    id: uuid().defaultRandom().primaryKey(),
    eventId: uuid('event_id').notNull().defaultRandom(),
    companyId: uuid('company_id').notNull(),
    exportId: uuid('export_id').notNull(),
    eventType: varchar('event_type', { length: 40 })
      .$type<ContractorProofExportOutboxEvent>()
      .notNull(),
    eventVersion: bigint('event_version', { mode: 'bigint' }).notNull().default(1n),
    correlationId: text('correlation_id').notNull(),
    payload: jsonb().$type<Readonly<Record<string, unknown>>>().notNull(),
    attempt: bigint({ mode: 'bigint' }).notNull().default(0n),
    claimOwner: text('claim_owner'),
    claimExpiresAt: timestamp('claim_expires_at', withTimezone),
    nextAttemptAt: timestamp('next_attempt_at', withTimezone).notNull().defaultNow(),
    publishedAt: timestamp('published_at', withTimezone),
    createdAt: timestamp('created_at', withTimezone).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', withTimezone).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId, table.exportId],
      foreignColumns: [contractorProofExports.companyId, contractorProofExports.id],
      name: 'contractor_proof_export_outbox_company_export_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    unique('contractor_proof_export_outbox_company_event_id_unique').on(
      table.companyId,
      table.eventId,
    ),
    index('contractor_proof_export_outbox_due_idx')
      .on(table.nextAttemptAt, table.createdAt)
      .where(sql`${table.publishedAt} is null`),
    check(
      'contractor_proof_export_outbox_event_type_check',
      sql`${table.eventType} in (${raw(inList(CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENTS))})`,
    ),
    check('contractor_proof_export_outbox_attempt_check', sql`${table.attempt} >= 0`),
    check('contractor_proof_export_outbox_event_version_check', sql`${table.eventVersion} > 0`),
    check(
      'contractor_proof_export_outbox_claim_check',
      sql`(${table.claimOwner} is null) = (${table.claimExpiresAt} is null)`,
    ),
    check(
      'contractor_proof_export_outbox_payload_check',
      sql`jsonb_typeof(${table.payload}) = 'object'`,
    ),
  ],
)
