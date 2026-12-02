/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2, contra Postgres: o `SendNfeXmlToClient` com o repositório de verdade. Um toque grava, numa transação, a
 * conversa, a mensagem, o outbox e o registro; o mesmo toque devolve a mesma resposta (idempotência); outro toque ao
 * mesmo endereço é "já enviado"; o endereço digitado com "guardar" vira contato `nfe_xml` do cliente com auditoria sem o
 * endereço em claro; outra empresa não alcança a nota; o estado (GET) lê as opções mascaradas e o histórico; a linha
 * do tempo da viagem mostra cada destinatário como `document.nfe_xml_sent`, com o endereço só mascarado.
 */
import { describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import { runNotificationSchemaMigrations } from '../../src/database/notification-migration.service.js'
import type { NfeXmlDeliveryDependencies } from '../../src/nfe-xml-delivery/application/send-nfe-xml-to-client.use-case.js'
import { createSendNfeXmlToClientUseCase } from '../../src/nfe-xml-delivery/application/send-nfe-xml-to-client.use-case.js'
import { createReadNfeXmlDeliveryStateUseCase } from '../../src/nfe-xml-delivery/application/read-nfe-xml-delivery-state.use-case.js'
import { createDrizzleNfeXmlDeliveryUnitOfWork } from '../../src/nfe-xml-delivery/infrastructure/drizzle-nfe-xml-delivery.repository.js'
import { listTripTimeline } from '../../src/trips/infrastructure/trip-timeline.query.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const COMPANY_ID = '00000000-0000-4000-8000-000000349001'
const OTHER_COMPANY_ID = '00000000-0000-4000-8000-000000349002'
const USER_ID = '00000000-0000-4000-8000-000000349011'
const TRIP_ID = '00000000-0000-4000-8000-000000349021'
const TRIP_DOCUMENT_ID = '00000000-0000-4000-8000-000000349031'
const DOCUMENT_ID = '00000000-0000-4000-8000-000000349041'
const OBJECT_ID = '00000000-0000-4000-8000-000000349051'
const IMPORT_ID = '00000000-0000-4000-8000-000000349061'
const CONTACT_ID = '00000000-0000-4000-8000-000000349071'
const TAX_ID = '12345678000190'
const SHA = 'b'.repeat(64)
const NOW = new Date('2026-12-01T15:00:00.000Z')

describe('envio do XML da NF-e contra Postgres (spec 349 T2)', () => {
  testWithPostgres(
    'enfileira, repete idempotente, "já enviado", guarda o digitado e lê o estado',
    async () => {
      await withDisposableDatabase(async (provider) => {
        await seed(provider)
        let sequence = 0
        const dependencies: NfeXmlDeliveryDependencies = {
          clock: () => NOW,
          findCurrentTripId: async () => TRIP_ID,
          newId: () => {
            sequence += 1
            return `00000000-0000-4000-8000-${String(900_000_000_000 + sequence)}`
          },
          unitOfWork: createDrizzleNfeXmlDeliveryUnitOfWork(provider.db),
        }
        const send = createSendNfeXmlToClientUseCase(dependencies)
        const read = createReadNfeXmlDeliveryStateUseCase(dependencies)
        const office = { kind: 'office' as const, userId: USER_ID }
        const target = { documentId: TRIP_DOCUMENT_ID, scope: 'trip' as const, tripId: TRIP_ID }

        const first = await send({
          companyId: COMPANY_ID,
          correlationId: 'corr-349-t2',
          idempotencyKey: 'toque-integracao-0001',
          recipients: [
            { contactId: CONTACT_ID, kind: 'contact' },
            { address: 'Novo@Cliente.test', kind: 'address', saveToClient: true },
          ],
          requester: office,
          resend: false,
          target,
        })
        expect(first.results.map((item) => item.outcome)).toEqual(['queued', 'queued'])
        expect(JSON.stringify(first)).not.toContain('@cliente.test')

        const replay = await send({
          companyId: COMPANY_ID,
          correlationId: 'corr-349-t2',
          idempotencyKey: 'toque-integracao-0001',
          recipients: [
            { contactId: CONTACT_ID, kind: 'contact' },
            { address: 'Novo@Cliente.test', kind: 'address', saveToClient: true },
          ],
          requester: office,
          resend: false,
          target,
        })
        expect(replay).toEqual({ ...first, replayed: true })

        const again = await send({
          companyId: COMPANY_ID,
          correlationId: 'corr-349-t2',
          idempotencyKey: 'toque-integracao-0002',
          recipients: [{ contactId: CONTACT_ID, kind: 'contact' }],
          requester: office,
          resend: false,
          target,
        })
        expect(again.results[0]?.outcome).toBe('already_sent')

        const db = provider.db
        const deliveries = await db.execute<{ mail_message_id: null | string; status: string }>(
          sql`select status, mail_message_id from nfe_xml_deliveries where company_id = ${COMPANY_ID}`,
        )
        expect(deliveries).toHaveLength(2)
        expect(
          deliveries.every((row) => row.status === 'queued' && row.mail_message_id !== null),
        ).toBe(true)
        const outbox = await db.execute<{ count: string }>(
          sql`select count(*)::text as count from contractor_mail_outbox where company_id = ${COMPANY_ID}`,
        )
        expect(outbox[0]?.count).toBe('2')
        const messages = await db.execute<{
          body_html: string
          subject: string
          to_addresses: string[]
        }>(
          sql`select subject, body_html, to_addresses from contractor_mail_messages where company_id = ${COMPANY_ID} order by to_addresses`,
        )
        expect(messages.map((row) => row.to_addresses[0]).sort()).toEqual([
          'Novo@Cliente.test',
          'compras@cliente.test',
        ])
        const firstMessage = messages.find((row) => row.to_addresses[0] === 'compras@cliente.test')
        expect(firstMessage?.subject).toBe('XML da NF-e 4321')
        expect(firstMessage?.body_html).toContain('Indústria &amp; Cia')

        const saved = await db.execute<{ address: string; purpose: string }>(
          sql`select address, purpose from delivery_client_contacts where company_id = ${COMPANY_ID} order by address`,
        )
        expect([...saved].sort((a, b) => (a.address < b.address ? -1 : 1))).toEqual([
          { address: 'Novo@Cliente.test', purpose: 'nfe_xml' },
          { address: 'compras@cliente.test', purpose: 'nfe_xml' },
        ])
        const audit = await db.execute<{ metadata: unknown }>(
          sql`select metadata from audit_logs where company_id = ${COMPANY_ID} and action = 'delivery-client-email.created'`,
        )
        expect(audit).toHaveLength(1)
        expect(JSON.stringify(audit)).not.toContain('Novo@Cliente.test')

        const state = await read({ companyId: COMPANY_ID, driverId: null, target })
        expect(state.required).toBe(true)
        expect(state.dailyRemaining).toBe(2)
        expect(state.deliveries).toHaveLength(2)
        expect(state.recipients.filter((option) => option.source === 'client')).toHaveLength(2)
        expect(JSON.stringify(state)).not.toContain('@cliente.test')

        const timeline = await listTripTimeline(provider.db, {
          companyId: COMPANY_ID,
          cursor: null,
          limit: 50,
          tripId: TRIP_ID,
        })
        const xmlItems = timeline.items.filter((item) => item.kind === 'document.nfe_xml_sent')
        expect(xmlItems).toHaveLength(2)
        for (const item of xmlItems) {
          expect(item.nfeXmlDelivery?.status).toBe('queued')
          expect(item.nfeXmlDelivery?.addressMasked).toContain('***@')
          expect(item.channel).toBe('backoffice')
          expect(item.document?.id).toBe(TRIP_DOCUMENT_ID)
        }
        expect(JSON.stringify(xmlItems)).not.toContain('@cliente.test')
        const otherCompany = await listTripTimeline(provider.db, {
          companyId: OTHER_COMPANY_ID,
          cursor: null,
          limit: 50,
          tripId: TRIP_ID,
        })
        expect(otherCompany.items.filter((item) => item.kind === 'document.nfe_xml_sent')).toEqual(
          [],
        )

        await expect(
          send({
            companyId: OTHER_COMPANY_ID,
            correlationId: 'corr-349-t2',
            idempotencyKey: 'toque-integracao-0003',
            recipients: [{ kind: 'nfe_recipient' }],
            requester: office,
            resend: false,
            target,
          }),
        ).rejects.toMatchObject({ code: 'NFE_XML_DOCUMENT_NOT_FOUND' })
      })
    },
  )
})

async function seed(provider: TestDatabase): Promise<void> {
  const db = provider.db
  for (const companyId of [COMPANY_ID, OTHER_COMPANY_ID]) {
    await db.execute(sql`insert into companies (id, status) values (${companyId}, 'active')`)
  }
  await db.execute(sql`insert into identity_users (id, status) values (${USER_ID}, 'active')`)
  await db.execute(
    sql`insert into user_company_memberships (id, user_id, company_id, status)
        values (gen_random_uuid(), ${USER_ID}, ${COMPANY_ID}, 'active')`,
  )
  await db.execute(
    sql`insert into company_contacts (company_id, kind, value, position)
        values (${COMPANY_ID}, 'email', 'escritorio@transportadora.test', 0)`,
  )
  await db.execute(
    sql`insert into contractor_mail_settings (company_id, secret_envelope, sender_address, sender_name, reply_domain, sending_verified_at)
        values (${COMPANY_ID}, '{}'::jsonb, 'envio@transportadora.test', 'Transportadora', 'resposta.transportadora.test', now())`,
  )
  await db.execute(
    sql`insert into notification.templates (company_id, key, channel, locale, version, subject, body)
        values (${COMPANY_ID}, 'nfe.xml-cliente', 'email', 'pt-BR', 1, 'XML da NF-e {{nota}}',
          '<html><body><!-- mensagem --><p>XML da NF-e {{nota}} de {{emitente}}.</p><!-- /mensagem --></body></html>')`,
  )
  await db.execute(
    sql`insert into nfe_imports (id, company_id, correlation_id, idempotency_key, request_fingerprint,
          requested_by_user_id, source, status, received_count)
        values (${IMPORT_ID}, ${COMPANY_ID}, 'corr', 'idem-349', 'fp-349', ${USER_ID}, 'upload', 'completed', 1)`,
  )
  await db.execute(
    sql`insert into stored_objects (id, company_id, provider, bucket, object_key, mime_type, size_bytes, sha256, status, purpose)
        values (${OBJECT_ID}, ${COMPANY_ID}, 'minio', 'transportada-private', ${`tenants/${COMPANY_ID}/nfe/x.xml`},
          'application/xml', 2048, ${SHA}, 'final', 'nfe_document')`,
  )
  await db.execute(
    sql`insert into nfe_documents (id, company_id, import_id, access_key, model, series, number, issued_at,
          operation_nature, operation_type, products_value, total_value, status, authorization_protocol,
          source, xml_object_id, xml_sha256, created_by_user_id, recipient_email)
        values (${DOCUMENT_ID}, ${COMPANY_ID}, ${IMPORT_ID}, ${'35261212345678000190550010000043211000043210'}, '55', '1',
          '4321', '2026-11-30T12:00:00Z', 'Venda', '1', '100.0000', '100.0000', 'authorized', '135260000000001',
          'upload', ${OBJECT_ID}, ${SHA}, ${USER_ID}, 'nota@cliente.test')`,
  )
  await db.execute(
    sql`insert into nfe_participants (company_id, document_id, role, tax_id, legal_name)
        values (${COMPANY_ID}, ${DOCUMENT_ID}, 'emitter', '99888777000166', 'Indústria & Cia'),
               (${COMPANY_ID}, ${DOCUMENT_ID}, 'recipient', ${TAX_ID}, 'Mercado')`,
  )
  await db.execute(sql`insert into trips (id, company_id) values (${TRIP_ID}, ${COMPANY_ID})`)
  await db.execute(
    sql`insert into trip_documents (id, company_id, trip_id, nfe_document_id)
        values (${TRIP_DOCUMENT_ID}, ${COMPANY_ID}, ${TRIP_ID}, ${DOCUMENT_ID})`,
  )
  await db.execute(
    sql`insert into delivery_clients (company_id, tax_id, needs_nfe_xml) values (${COMPANY_ID}, ${TAX_ID}, true)`,
  )
  await db.execute(
    sql`insert into delivery_client_contacts (id, company_id, tax_id, purpose, address, label, created_by_kind, created_by_user_id)
        values (${CONTACT_ID}, ${COMPANY_ID}, ${TAX_ID}, 'nfe_xml', 'compras@cliente.test', 'Compras', 'office', ${USER_ID})`,
  )
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    migrate: async (connectionString) => {
      await runDatabaseMigrations({ connectionString })
      await runNotificationSchemaMigrations({ connectionString })
    },
    namePrefix: 'transportada_349_t2',
    open: (connectionString) => createDrizzleProvider({ connection: connectionString }),
    operation,
  })
}
