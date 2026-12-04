/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B4: o que o portal do contratante oferece em cada empresa. Sem linha vale o padrão (tudo desligado,
 * 30 dias de inativo). `updated_by_user_id` fica sem chave estrangeira de propósito, como nas outras
 * configurações da empresa: é rastro de quem decidiu e não pode travar a linha.
 */
import { sql } from 'drizzle-orm'
import { boolean, check, foreignKey, integer, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'

import {
  CONTRACTOR_PORTAL_INACTIVE_DAYS_DEFAULT,
  CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX,
  CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN,
} from '../shared/contractor-portal-settings.constant.js'
import { companies } from './identity.schema.js'

export const companyContractorPortalSettings = pgTable(
  'company_contractor_portal_settings',
  {
    companyId: uuid('company_id').primaryKey(),
    assistantEnabled: boolean('assistant_enabled').notNull().default(false),
    recommendationsEnabled: boolean('recommendations_enabled').notNull().default(false),
    coverageCitiesEnabled: boolean('coverage_cities_enabled').notNull().default(false),
    inactiveRecipientDays: integer('inactive_recipient_days')
      .notNull()
      .default(CONTRACTOR_PORTAL_INACTIVE_DAYS_DEFAULT),
    updatedByUserId: uuid('updated_by_user_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'company_contractor_portal_settings_company_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    check(
      'company_contractor_portal_settings_inactive_days_check',
      sql`${table.inactiveRecipientDays} between ${sql.raw(String(CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN))} and ${sql.raw(String(CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX))}`,
    ),
  ],
)
