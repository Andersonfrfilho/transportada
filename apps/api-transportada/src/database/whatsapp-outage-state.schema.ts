/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

import { companies } from './identity.schema.js'
import { inList } from './schema-check.constant.js'

export const WHATSAPP_OUTAGE_CAUSES = ['device_removed', 'unknown', 'unstable'] as const

/**
 * Spec 346 T2: **onde está a queda do WhatsApp de cada empresa.** Uma linha por empresa. `checks` são as últimas
 * leituras ao vivo do Evolution (estado e horário, no máximo as mais recentes), e é sobre elas que a política decide
 * se a queda se confirma. `down_notified_at` e `unreachable_notified_at` garantem um aviso por queda e um por hora de
 * "não consegui conferir". Não guarda número, chave nem QR: só estado, horários e a causa classificada.
 */
export const whatsappOutageStates = pgTable(
  'whatsapp_outage_states',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    checks: jsonb('checks').$type<readonly { at: string; state: string }[]>().notNull().default([]),
    cause: text('cause'),
    outageStartedAt: timestamp('outage_started_at', { withTimezone: true }),
    downNotifiedAt: timestamp('down_notified_at', { withTimezone: true }),
    unreachableNotifiedAt: timestamp('unreachable_notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'whatsapp_outage_states_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('whatsapp_outage_states_company_id_unique').on(table.companyId),
    check(
      'whatsapp_outage_states_cause_check',
      sql`${table.cause} is null or ${table.cause} in (${sql.raw(inList(WHATSAPP_OUTAGE_CAUSES))})`,
    ),
  ],
)
