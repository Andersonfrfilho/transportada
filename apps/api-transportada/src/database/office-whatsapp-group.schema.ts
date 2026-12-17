/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  foreignKey,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

import { companies, userCompanyMemberships } from './identity.schema.js'

/**
 * Spec 355 T1: **o grupo de WhatsApp do escritório**, de onde se emite CT-e e se fatura por mensagem. O `@g.us` é a
 * identidade (mesmo padrão de `fleet_driver_whatsapp_groups`): quem fala no grupo age em nome do
 * `responsible_user_id`, e o servidor revalida a membership dele a cada passo. O mesmo grupo não pode ser de dois
 * donos na empresa; entre as três tabelas de grupo quem decide é `lockWhatsappGroupIdentity`. Várias entradas por
 * empresa (um escritório pode ter mais de um grupo); `enabled` desliga sem apagar.
 */
export const officeWhatsappGroups = pgTable(
  'office_whatsapp_groups',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    groupJid: text('group_jid').notNull(),
    groupName: text('group_name').notNull().default(''),
    responsibleUserId: uuid('responsible_user_id').notNull(),
    enabled: boolean().notNull().default(true),
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'office_whatsapp_groups_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.responsibleUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'office_whatsapp_groups_responsible_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.createdByUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'office_whatsapp_groups_created_by_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('office_whatsapp_groups_company_group_unique').on(table.companyId, table.groupJid),
    check(
      'office_whatsapp_groups_group_jid_check',
      sql`${table.groupJid} ~ '^[0-9]+(-[0-9]+)?@g\\.us$'`,
    ),
  ],
)
