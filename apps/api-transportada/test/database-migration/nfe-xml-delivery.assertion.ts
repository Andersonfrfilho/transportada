/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1: o envio do XML da NF-e ao cliente. Prova, contra o Postgres: a marca do cliente e o override da parada
 * nascem com o padrão (false / nulo); o contato `nfe_xml` passa na CHECK; o fio `nfe_xml_delivery` existe só sem
 * contratante (e o resto continua exigindo uma); os e-mails do override são um contato **ou** um endereço, sem repetir
 * (caixa ignorada); o registro do envio amarra quem pediu ao canal, motivo ao estado, endereço ao `skipped` e a chave
 * de idempotência é única por empresa. O rollback recusa com dado gravado e, sem ele, desfaz tudo; a migration reaplica.
 */
import { join } from 'node:path'

import type { SQL } from 'bun'
import { expect } from 'bun:test'

import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import { CHECK_VIOLATION, UNIQUE_VIOLATION } from './business-calendar-constraints.assertion.js'
import { expectQueryToFail, migrationsDirectory, readMigrationNames } from './support.js'

const MIGRATION_SUFFIX = '_nfe_xml_delivery'
const ZERO_SHA256 = '0'.repeat(64)

export type NfeXmlDeliveryProbe = Readonly<{
  companyId: string
  connectionString: string
  database: SQL
  directories: readonly string[]
  tripId: string
  userId: string
}>

type Ids = Readonly<{
  client: string
  contact: string
  importId: string
  nfe: string
  stop: string
  taxId: string
  tripDocument: string
  xmlObject: string
}>

/** O rollback.sql abre a própria transação: a recusa a deixa abortada, e o `ROLLBACK` a fecha. */
async function expectRollbackRefused(
  database: SQL,
  rollback: string,
  message: string,
): Promise<void> {
  let refusal: unknown
  try {
    await database.unsafe(rollback)
  } catch (error) {
    refusal = error
  }
  await database.unsafe('ROLLBACK')
  expect(refusal).toBeInstanceOf(Error)
  expect((refusal as { readonly errno?: unknown }).errno).toBe('P0001')
  expect((refusal as Error).message).toContain(message)
}

async function columnExists(database: SQL, table: string, column: string): Promise<boolean> {
  const rows = (await database`
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = ${table} and column_name = ${column}
  `) as unknown[]
  return rows.length === 1
}

async function tableExists(database: SQL, table: string): Promise<boolean> {
  const rows = (await database`
    select 1 from information_schema.tables where table_schema = 'public' and table_name = ${table}
  `) as unknown[]
  return rows.length === 1
}

async function insertFixture(probe: NfeXmlDeliveryProbe, ids: Ids): Promise<void> {
  const { companyId, database, tripId, userId } = probe
  await database`
    insert into stored_objects (
      id, company_id, provider, bucket, object_key, mime_type, size_bytes, sha256, status, purpose
    ) values (
      ${ids.xmlObject}, ${companyId}, 's3', 'fiscal', ${`nfe/${ids.xmlObject}.xml`}, 'application/xml', 1024,
      ${ZERO_SHA256}, 'final', 'nfe_document'
    )
  `
  await database`
    insert into nfe_imports (
      id, company_id, source, requested_by_user_id, correlation_id, idempotency_key, request_fingerprint, status
    ) values (
      ${ids.importId}, ${companyId}, 'upload', ${userId}, 'correlation-349', 'idem-349', 'fingerprint-349', 'completed'
    )
  `
  await database`
    insert into nfe_documents (
      id, company_id, access_key, model, number, series, issued_at, operation_nature, operation_type,
      status, source, total_value, products_value, authorization_protocol,
      xml_object_id, xml_sha256, import_id, created_by_user_id
    ) values (
      ${ids.nfe}, ${companyId}, ${'3'.repeat(44)}, '55', '3491', '1', now(), 'venda', '1',
      'authorized', 'upload', '100.00', '100.00', '135240349',
      ${ids.xmlObject}, ${ZERO_SHA256}, ${ids.importId}, ${userId}
    )
  `
  await database`
    insert into trip_stops (id, company_id, trip_id, sequence, address_key, label)
    values (${ids.stop}, ${companyId}, ${tripId}, 349, 'probe-address-349', 'Parada de prova 349')
  `
  await database`
    insert into trip_documents (id, company_id, trip_id, nfe_document_id, stop_id)
    values (${ids.tripDocument}, ${companyId}, ${tripId}, ${ids.nfe}, ${ids.stop})
  `
  await database`
    insert into delivery_clients (id, company_id, tax_id, display_name)
    values (${ids.client}, ${companyId}, ${ids.taxId}, 'Cliente 349')
  `
}

async function removeFixture(probe: NfeXmlDeliveryProbe, ids: Ids): Promise<void> {
  const { database } = probe
  await database`delete from trip_documents where id = ${ids.tripDocument}`
  await database`delete from trip_stops where id = ${ids.stop}`
  await database`delete from nfe_documents where id = ${ids.nfe}`
  await database`delete from nfe_imports where id = ${ids.importId}`
  await database`delete from stored_objects where id = ${ids.xmlObject}`
  await database`delete from delivery_clients where id = ${ids.client}`
}

type DeliveryRow = Readonly<{
  address?: null | string
  addressSource?: null | string
  channel?: string
  deliveryKey?: string
  reason?: null | string
  requestedByUserId?: null | string
  requesterKind?: string
  status?: string
}>

function insertDelivery(probe: NfeXmlDeliveryProbe, ids: Ids, row: DeliveryRow): Promise<unknown> {
  const { companyId, database, userId } = probe
  const address = row.address === undefined ? 'compras@cliente.com.br' : row.address
  const addressSource =
    row.addressSource === undefined ? (address === null ? null : 'client') : row.addressSource
  return database`
    insert into nfe_xml_deliveries (
      company_id, request_id, nfe_document_id, trip_id, trip_document_id, stop_id, requester_kind,
      requested_by_user_id, channel, address, address_source, status, reason, delivery_key, xml_sha256
    ) values (
      ${companyId}, ${crypto.randomUUID()}, ${ids.nfe}, ${probe.tripId}, ${ids.tripDocument}, ${ids.stop},
      ${row.requesterKind ?? 'driver'},
      ${row.requestedByUserId === undefined ? userId : row.requestedByUserId},
      ${row.channel ?? 'app'}, ${address}, ${addressSource}, ${row.status ?? 'queued'},
      ${row.reason ?? null}, ${row.deliveryKey ?? `nfe-xml:${crypto.randomUUID()}`}, ${ZERO_SHA256}
    )
  `
}

async function assertConstraints(probe: NfeXmlDeliveryProbe, ids: Ids): Promise<void> {
  const { companyId, database, userId } = probe

  const [client] = (await database`
    select needs_nfe_xml from delivery_clients where id = ${ids.client}
  `) as readonly { readonly needs_nfe_xml: boolean }[]
  expect(client?.needs_nfe_xml).toBe(false)
  const [stop] = (await database`
    select nfe_xml_required from trip_stops where id = ${ids.stop}
  `) as readonly { readonly nfe_xml_required: boolean | null }[]
  expect(stop?.nfe_xml_required).toBeNull()

  await database`
    insert into delivery_client_contacts (id, company_id, tax_id, purpose, address, created_by_kind, created_by_user_id)
    values (${ids.contact}, ${companyId}, ${ids.taxId}, 'nfe_xml', 'xml@cliente.com.br', 'office', ${userId})
  `

  // O fio do XML não tem contratante; os demais continuam exigindo uma.
  await database`
    insert into contractor_mail_threads (company_id, subject_type, subject_id, reply_token_hash)
    values (${companyId}, 'nfe_xml_delivery', ${crypto.randomUUID()}, ${'a'.repeat(64)})
  `
  await expectQueryToFail(
    database`
      insert into contractor_mail_threads (company_id, subject_type, subject_id, reply_token_hash)
      values (${companyId}, 'address_correction', ${crypto.randomUUID()}, ${'b'.repeat(64)})
    `,
    CHECK_VIOLATION,
    'contractor_mail_threads_contractor_setup_test_check',
  )

  // O override da parada: contato ou endereço, nunca os dois, e sem repetir endereço (caixa ignorada).
  await database`
    insert into trip_stop_nfe_xml_recipients (company_id, stop_id, contact_id, created_by_user_id)
    values (${companyId}, ${ids.stop}, ${ids.contact}, ${userId})
  `
  await database`
    insert into trip_stop_nfe_xml_recipients (company_id, stop_id, address, created_by_user_id)
    values (${companyId}, ${ids.stop}, 'Fiscal@Cliente.com.br', ${userId})
  `
  await expectQueryToFail(
    database`
      insert into trip_stop_nfe_xml_recipients (company_id, stop_id, address, created_by_user_id)
      values (${companyId}, ${ids.stop}, 'fiscal@cliente.com.br', ${userId})
    `,
    UNIQUE_VIOLATION,
    'trip_stop_nfe_xml_recipients_stop_address_unique',
  )
  await expectQueryToFail(
    database`
      insert into trip_stop_nfe_xml_recipients (company_id, stop_id, contact_id, address, created_by_user_id)
      values (${companyId}, ${ids.stop}, ${ids.contact}, 'outro@cliente.com.br', ${userId})
    `,
    CHECK_VIOLATION,
    'trip_stop_nfe_xml_recipients_target_check',
  )

  // O registro do envio.
  await insertDelivery(probe, ids, { deliveryKey: 'nfe-xml:probe-349' })
  await expectQueryToFail(
    insertDelivery(probe, ids, { deliveryKey: 'nfe-xml:probe-349' }),
    UNIQUE_VIOLATION,
    'nfe_xml_deliveries_company_delivery_key_unique',
  )
  await insertDelivery(probe, ids, {
    address: null,
    channel: 'auto',
    reason: 'no_recipient',
    requestedByUserId: null,
    requesterKind: 'automation',
    status: 'skipped',
  })
  await expectQueryToFail(
    insertDelivery(probe, ids, { channel: 'auto', requesterKind: 'automation' }),
    CHECK_VIOLATION,
    'nfe_xml_deliveries_requester_channel_check',
  )
  await expectQueryToFail(
    insertDelivery(probe, ids, { channel: 'panel' }),
    CHECK_VIOLATION,
    'nfe_xml_deliveries_requester_channel_check',
  )
  await expectQueryToFail(
    insertDelivery(probe, ids, { reason: 'send_failed' }),
    CHECK_VIOLATION,
    'nfe_xml_deliveries_reason_status_check',
  )
  await expectQueryToFail(
    insertDelivery(probe, ids, { status: 'failed' }),
    CHECK_VIOLATION,
    'nfe_xml_deliveries_reason_status_check',
  )
  await expectQueryToFail(
    insertDelivery(probe, ids, { address: null }),
    CHECK_VIOLATION,
    'nfe_xml_deliveries_address_check',
  )
  await expectQueryToFail(
    insertDelivery(probe, ids, { address: 'sem-arroba' }),
    CHECK_VIOLATION,
    'nfe_xml_deliveries_address_check',
  )
  await expectQueryToFail(
    insertDelivery(probe, ids, { status: 'sent' }),
    CHECK_VIOLATION,
    'nfe_xml_deliveries_sent_at_check',
  )
}

export async function assertNfeXmlDelivery(probe: NfeXmlDeliveryProbe): Promise<void> {
  const { companyId, connectionString, database } = probe
  const directory = probe.directories.find((name) => name.endsWith(MIGRATION_SUFFIX))
  if (directory === undefined) throw new Error('nfe_xml_delivery is required')
  const rollback = await Bun.file(
    join(migrationsDirectory.pathname, directory, 'rollback.sql'),
  ).text()

  const ids: Ids = {
    client: crypto.randomUUID(),
    contact: crypto.randomUUID(),
    importId: crypto.randomUUID(),
    nfe: crypto.randomUUID(),
    stop: crypto.randomUUID(),
    taxId: String(Math.floor(Math.random() * 1e11)).padStart(11, '0'),
    tripDocument: crypto.randomUUID(),
    xmlObject: crypto.randomUUID(),
  }
  await insertFixture(probe, ids)
  await assertConstraints(probe, ids)

  // Recusa com qualquer dado da feature, um de cada vez, na ordem do script.
  await expectRollbackRefused(database, rollback, 'nfe_xml_deliveries has recorded')
  await database`delete from nfe_xml_deliveries where company_id = ${companyId}`
  await expectRollbackRefused(database, rollback, 'trip_stop_nfe_xml_recipients has')
  await database`delete from trip_stop_nfe_xml_recipients where company_id = ${companyId}`
  await database`update trip_stops set nfe_xml_required = true where id = ${ids.stop}`
  await expectRollbackRefused(database, rollback, 'nfe_xml_required overrides')
  await database`update trip_stops set nfe_xml_required = null where id = ${ids.stop}`
  await database`update delivery_clients set needs_nfe_xml = true where id = ${ids.client}`
  await expectRollbackRefused(database, rollback, 'needs_nfe_xml marks')
  await database`update delivery_clients set needs_nfe_xml = false where id = ${ids.client}`
  await expectRollbackRefused(database, rollback, 'nfe_xml contacts')
  await database`delete from delivery_client_contacts where id = ${ids.contact}`
  await expectRollbackRefused(database, rollback, 'nfe_xml_delivery threads')
  await database`delete from contractor_mail_threads where subject_type = 'nfe_xml_delivery'`
  expect(await readMigrationNames(database)).toContain(directory)

  await database.unsafe(rollback)
  expect(await readMigrationNames(database)).not.toContain(directory)
  expect(await tableExists(database, 'nfe_xml_deliveries')).toBe(false)
  expect(await tableExists(database, 'trip_stop_nfe_xml_recipients')).toBe(false)
  expect(await columnExists(database, 'trip_stops', 'nfe_xml_required')).toBe(false)
  expect(await columnExists(database, 'delivery_clients', 'needs_nfe_xml')).toBe(false)
  await expectQueryToFail(
    database`
      insert into delivery_client_contacts (company_id, tax_id, purpose, address, created_by_kind, created_by_user_id)
      values (${companyId}, ${ids.taxId}, 'nfe_xml', 'xml@cliente.com.br', 'office', ${probe.userId})
    `,
    CHECK_VIOLATION,
    'delivery_client_contacts_purpose_check',
  )

  await runDatabaseMigrations({ connectionString })
  expect(await readMigrationNames(database)).toContain(directory)
  expect(await tableExists(database, 'nfe_xml_deliveries')).toBe(true)
  await removeFixture(probe, ids)
}
