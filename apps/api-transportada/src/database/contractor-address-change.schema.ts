/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import { companies, userCompanyMemberships } from './identity.schema.js'
import { nfeDocuments } from './nfe.schema.js'
import { deliveryAddressOverrides } from './trip.schema.js'

export const CONTRACTOR_ADDRESS_CHANGE_STATUSES = ['pending', 'confirmed', 'refused'] as const
export type ContractorAddressChangeStatus = (typeof CONTRACTOR_ADDRESS_CHANGE_STATUSES)[number]

const STATUS_LIST = sql.raw(CONTRACTOR_ADDRESS_CHANGE_STATUSES.map((s) => `'${s}'`).join(', '))

/**
 * Spec 348 D23 (T4c): o **pedido** de alteração de endereço que a contratante faz pelo portal. Não é o
 * endereço — é o pedido, e ele é a trilha: quem pediu (`requested_by_membership_id`), quando
 * (`created_at`), quem decidiu (`decided_by_membership_id`), quando (`decided_at`) e, se confirmado,
 * qual desvio de endereço nasceu dele (`delivery_address_override_id`).
 *
 * A nota é a NF-e (`nfe_document_id`), não a `trip_documents`: a contratante pode pedir com a nota
 * ainda "Recebida", fora de viagem. A confirmação do escritório é que exige a nota numa viagem ainda
 * não despachada, porque é o desvio da ADR-0043 §3 (D9) que muda a parada — o cadastro da nota e o
 * XML fiscal nunca são tocados.
 *
 * Endereço em texto como a contratante digitou, mais o código IBGE quando o servidor o resolveu: o
 * escritório confere o texto, a parada usa CEP, número e município.
 */
export const contractorAddressChangeRequests = pgTable(
  'contractor_address_change_requests',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    nfeDocumentId: uuid('nfe_document_id').notNull(),
    requestedByMembershipId: uuid('requested_by_membership_id').notNull(),
    postalCode: text('postal_code').notNull(),
    street: text().notNull(),
    number: text().notNull(),
    complement: text(),
    district: text(),
    city: text().notNull(),
    state: text().notNull(),
    cityCode: text('city_code'),
    reason: text(),
    status: text().$type<ContractorAddressChangeStatus>().notNull().default('pending'),
    decidedByMembershipId: uuid('decided_by_membership_id'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    deliveryAddressOverrideId: uuid('delivery_address_override_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'contractor_address_change_requests_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.nfeDocumentId],
      foreignColumns: [nfeDocuments.companyId, nfeDocuments.id],
      name: 'contractor_address_change_requests_company_document_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.requestedByMembershipId, table.companyId],
      foreignColumns: [userCompanyMemberships.id, userCompanyMemberships.companyId],
      name: 'contractor_address_change_requests_requester_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.decidedByMembershipId, table.companyId],
      foreignColumns: [userCompanyMemberships.id, userCompanyMemberships.companyId],
      name: 'contractor_address_change_requests_decider_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.deliveryAddressOverrideId],
      foreignColumns: [deliveryAddressOverrides.id],
      name: 'contractor_address_change_requests_override_fk',
    })
      .onDelete('set null')
      .onUpdate('cascade'),
    /** Um pedido aberto por nota: o segundo, enquanto o primeiro espera, é `409`, não fila. */
    uniqueIndex('contractor_address_change_requests_one_pending_idx')
      .on(table.companyId, table.nfeDocumentId)
      .where(sql`${table.status} = 'pending'`),
    index('contractor_address_change_requests_company_status_idx').on(
      table.companyId,
      table.status,
      table.createdAt,
    ),
    check(
      'contractor_address_change_requests_status_check',
      sql`${table.status} in (${STATUS_LIST})`,
    ),
    check(
      'contractor_address_change_requests_postal_code_check',
      sql`${table.postalCode} ~ '^[0-9]{8}$'`,
    ),
    check('contractor_address_change_requests_state_check', sql`${table.state} ~ '^[A-Z]{2}$'`),
    check(
      'contractor_address_change_requests_city_code_check',
      sql`${table.cityCode} is null or ${table.cityCode} ~ '^[0-9]{7}$'`,
    ),
    check(
      'contractor_address_change_requests_text_check',
      sql`length(${table.street}) > 0 and length(${table.number}) > 0 and length(${table.city}) > 0`,
    ),
    /** Decidido carrega quem e quando; aberto não carrega nenhum dos dois. */
    check(
      'contractor_address_change_requests_decision_check',
      sql`(${table.status} = 'pending') = (${table.decidedAt} is null and ${table.decidedByMembershipId} is null)`,
    ),
    /** O desvio só existe para o confirmado — recusado nunca muda parada. */
    check(
      'contractor_address_change_requests_override_check',
      sql`${table.deliveryAddressOverrideId} is null or ${table.status} = 'confirmed'`,
    ),
  ],
)
