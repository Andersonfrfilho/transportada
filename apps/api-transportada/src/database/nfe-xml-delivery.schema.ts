/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 (T1): o envio do XML da NF-e ao cliente de entrega.
 *
 * - `trip_stop_nfe_xml_recipients`: os e-mails do override da parada (D2). Vale só enquanto a parada existir (ela é
 *   derivada e a reconciliação a recria; a nova herda do cadastro).
 * - `nfe_xml_deliveries`: o registro de cada destinatário de cada pedido (D8), com idempotência por endereço (D7).
 */
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import { DELIVERY_CLIENT_EMAIL_ADDRESS_PATTERN } from '../shared/delivery-client-email.constant.js'
import {
  NFE_XML_DELIVERY_ADDRESS_MAX_LENGTH,
  NFE_XML_DELIVERY_ADDRESS_SOURCES,
  NFE_XML_DELIVERY_CHANNELS,
  NFE_XML_DELIVERY_KEY_MAX_LENGTH,
  NFE_XML_DELIVERY_REASONS,
  NFE_XML_DELIVERY_REQUESTER_KINDS,
  NFE_XML_DELIVERY_STATUSES,
  type NfeXmlDeliveryAddressSource,
  type NfeXmlDeliveryChannel,
  type NfeXmlDeliveryReason,
  type NfeXmlDeliveryRequesterKind,
  type NfeXmlDeliveryStatus,
} from '../shared/nfe-xml-delivery.constant.js'
import { contractorMailMessages } from './contractor-mail.schema.js'
import { companies, identityUsers } from './identity.schema.js'
import { nfeDocuments } from './nfe.schema.js'
import { inList } from './schema-check.constant.js'
import { tripDocuments, trips, tripStops } from './trip.schema.js'

const raw = sql.raw
const ADDRESS_SHAPE = `${DELIVERY_CLIENT_EMAIL_ADDRESS_PATTERN}`

/**
 * D2: os e-mails do override da parada. Cada linha é **um** destinatário: um contato do cadastro (`contact_id`) ou um
 * endereço digitado na rota (`address`), nunca os dois. Apagar a parada (reconciliação) ou o contato apaga a linha.
 *
 * ⚠️ `contact_id` é **referência, não FK**, como `created_by_user_id`: a tabela de contatos não tem único
 * `(company_id, id)` para uma FK composta, e uma FK de uma coluna prenderia o rollback antigo da 279 (que apaga a visão
 * `delivery_client_emails`). Quem grava confere que o contato é da mesma empresa, canal `email`, do cliente da parada;
 * quem lê junta com `delivery_client_contacts` pela empresa e ignora o contato que não existe mais (apagado do cadastro).
 */
export const tripStopNfeXmlRecipients = pgTable(
  'trip_stop_nfe_xml_recipients',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    stopId: uuid('stop_id').notNull(),
    contactId: uuid('contact_id'),
    address: text(),
    /** Referência, não FK: como em `delivery_client_contacts`, a rota sobrevive a quem a editou. */
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_stop_nfe_xml_recipients_company_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.stopId],
      foreignColumns: [tripStops.companyId, tripStops.id],
      name: 'trip_stop_nfe_xml_recipients_stop_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    index('trip_stop_nfe_xml_recipients_stop_idx').on(table.companyId, table.stopId),
    uniqueIndex('trip_stop_nfe_xml_recipients_stop_contact_unique')
      .on(table.companyId, table.stopId, table.contactId)
      .where(sql`${table.contactId} is not null`),
    uniqueIndex('trip_stop_nfe_xml_recipients_stop_address_unique')
      .on(table.companyId, table.stopId, sql`lower(${table.address})`)
      .where(sql`${table.address} is not null`),
    check(
      'trip_stop_nfe_xml_recipients_target_check',
      sql`(${table.contactId} is null) <> (${table.address} is null)`,
    ),
    check(
      'trip_stop_nfe_xml_recipients_address_check',
      sql`${table.address} is null or (length(${table.address}) <= ${raw(String(NFE_XML_DELIVERY_ADDRESS_MAX_LENGTH))} and ${table.address} ~ ${raw(`'${ADDRESS_SHAPE}'`)})`,
    ),
  ],
)

/**
 * D8: uma linha por destinatário de cada pedido de envio do XML (um e-mail por endereço). As linhas de um mesmo pedido
 * dividem `request_id`; é por ele que o limite diário conta pedidos, não endereços (D7).
 *
 * - **Idempotência (D7):** `delivery_key` é única por empresa. A chave base é por (nota, endereço) — **não** pela parada,
 *   que a reconciliação recria com outro id — e as tentativas seguintes levam o sufixo `:retry:N` (depois de falha) ou
 *   `:resend:N` ("enviar de novo" explícito). Quem deriva é `nfe-xml-delivery.policy.ts`.
 * - **A parada é retrato, não FK:** `stop_id` guarda a parada do momento do pedido e sobrevive a ela.
 * - **Endereço em claro só aqui** (e no corpo do POST): resposta, log e evento levam `maskEmailAddress`.
 * - **`skipped` sem endereço** é o "não enviado" do automático (D12) quando não há e-mail nenhum (`no_recipient`).
 */
export const nfeXmlDeliveries = pgTable(
  'nfe_xml_deliveries',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    requestId: uuid('request_id').notNull(),
    nfeDocumentId: uuid('nfe_document_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    tripDocumentId: uuid('trip_document_id').notNull(),
    stopId: uuid('stop_id'),
    requesterKind: varchar('requester_kind', { length: 16 })
      .$type<NfeXmlDeliveryRequesterKind>()
      .notNull(),
    requestedByUserId: uuid('requested_by_user_id'),
    channel: varchar({ length: 16 }).$type<NfeXmlDeliveryChannel>().notNull(),
    address: text(),
    addressSource: varchar('address_source', { length: 16 }).$type<NfeXmlDeliveryAddressSource>(),
    /** Referência, não FK: o contato pode ser apagado do cadastro depois, e o registro fica. */
    contactId: uuid('contact_id'),
    status: varchar({ length: 16 }).$type<NfeXmlDeliveryStatus>().notNull(),
    reason: varchar({ length: 40 }).$type<NfeXmlDeliveryReason>(),
    deliveryKey: varchar('delivery_key', { length: NFE_XML_DELIVERY_KEY_MAX_LENGTH }).notNull(),
    /** A tentativa desta chave base: 0 na primeira, N no `:retry:N` / `:resend:N`. */
    attempt: integer().notNull().default(0),
    mailMessageId: uuid('mail_message_id'),
    /** O hash que o anexo tem de ter: cópia de `nfe_documents.xml_sha256` no pedido; o worker confere antes de anexar. */
    xmlSha256: text('xml_sha256').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (table) => [
    unique('nfe_xml_deliveries_company_id_id_unique').on(table.companyId, table.id),
    unique('nfe_xml_deliveries_company_delivery_key_unique').on(table.companyId, table.deliveryKey),
    uniqueIndex('nfe_xml_deliveries_company_mail_message_unique')
      .on(table.companyId, table.mailMessageId)
      .where(sql`${table.mailMessageId} is not null`),
    /** O estado da nota (já enviado? para quem?) e o limite diário: sempre por nota, do mais novo ao mais velho. */
    index('nfe_xml_deliveries_company_document_created_idx').on(
      table.companyId,
      table.nfeDocumentId,
      table.createdAt.desc(),
    ),
    index('nfe_xml_deliveries_company_trip_idx').on(table.companyId, table.tripId),
    index('nfe_xml_deliveries_company_request_idx').on(table.companyId, table.requestId),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'nfe_xml_deliveries_company_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.nfeDocumentId],
      foreignColumns: [nfeDocuments.companyId, nfeDocuments.id],
      name: 'nfe_xml_deliveries_document_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /** O rascunho apagado leva o registro junto (D4: o painel pode enviar em rascunho). */
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'nfe_xml_deliveries_trip_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'nfe_xml_deliveries_trip_document_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.requestedByUserId],
      foreignColumns: [identityUsers.id],
      name: 'nfe_xml_deliveries_requested_by_user_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.mailMessageId],
      foreignColumns: [contractorMailMessages.companyId, contractorMailMessages.id],
      name: 'nfe_xml_deliveries_mail_message_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    check(
      'nfe_xml_deliveries_requester_kind_check',
      sql`${table.requesterKind} in (${raw(inList(NFE_XML_DELIVERY_REQUESTER_KINDS))})`,
    ),
    check(
      'nfe_xml_deliveries_channel_check',
      sql`${table.channel} in (${raw(inList(NFE_XML_DELIVERY_CHANNELS))})`,
    ),
    /** O canal de cada quem (`NFE_XML_DELIVERY_CHANNELS_BY_REQUESTER`), e só a automação pede sem usuário. */
    check(
      'nfe_xml_deliveries_requester_channel_check',
      sql`(${table.requesterKind} = 'driver' and ${table.channel} in ('app', 'whatsapp') and ${table.requestedByUserId} is not null) or (${table.requesterKind} = 'office' and ${table.channel} = 'panel' and ${table.requestedByUserId} is not null) or (${table.requesterKind} = 'automation' and ${table.channel} = 'auto' and ${table.requestedByUserId} is null)`,
    ),
    check(
      'nfe_xml_deliveries_status_check',
      sql`${table.status} in (${raw(inList(NFE_XML_DELIVERY_STATUSES))})`,
    ),
    check(
      'nfe_xml_deliveries_reason_check',
      sql`${table.reason} is null or ${table.reason} in (${raw(inList(NFE_XML_DELIVERY_REASONS))})`,
    ),
    /** Motivo só no que não saiu: `failed` e `skipped` sempre dizem por quê; `queued` e `sent` nunca. */
    check(
      'nfe_xml_deliveries_reason_status_check',
      sql`(${table.status} in ('failed', 'skipped')) = (${table.reason} is not null)`,
    ),
    check(
      'nfe_xml_deliveries_address_source_check',
      sql`${table.addressSource} is null or ${table.addressSource} in (${raw(inList(NFE_XML_DELIVERY_ADDRESS_SOURCES))})`,
    ),
    /** Sem endereço só o `skipped`; com endereço, sempre a origem e a forma da CHECK do cadastro. */
    check(
      'nfe_xml_deliveries_address_check',
      sql`(${table.address} is null and ${table.addressSource} is null and ${table.status} = 'skipped') or (${table.address} is not null and ${table.addressSource} is not null and length(${table.address}) <= ${raw(String(NFE_XML_DELIVERY_ADDRESS_MAX_LENGTH))} and ${table.address} ~ ${raw(`'${ADDRESS_SHAPE}'`)})`,
    ),
    check(
      'nfe_xml_deliveries_delivery_key_check',
      sql`char_length(${table.deliveryKey}) between 1 and ${raw(String(NFE_XML_DELIVERY_KEY_MAX_LENGTH))}`,
    ),
    check('nfe_xml_deliveries_attempt_check', sql`${table.attempt} >= 0`),
    check('nfe_xml_deliveries_xml_sha256_check', sql`${table.xmlSha256} ~ '^[0-9a-f]{64}$'`),
    check(
      'nfe_xml_deliveries_sent_at_check',
      sql`(${table.status} = 'sent') = (${table.sentAt} is not null)`,
    ),
    /** Só o que foi para a fila tem mensagem; `skipped` nunca. */
    check(
      'nfe_xml_deliveries_mail_message_check',
      sql`${table.mailMessageId} is null or ${table.status} <> 'skipped'`,
    ),
  ],
)
