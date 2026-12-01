/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2b (D12, CA08), contra Postgres: o despacho comitado (`DrizzleTripRouteRepository.dispatch`) chama o envio
 * automático, que manda o XML sozinho, uma vez, só às notas vivas de cliente marcado. Cliente marcado com e-mail: um
 * e-mail na fila (canal `auto`, sem usuário). Marcado sem e-mail nenhum: "não enviado" com motivo `no_recipient`.
 * Cliente sem a marca e nota solta: nada. Despachar de novo, repetir o gatilho ou o vínculo tardio da mesma nota não
 * duplicam; a corrida perdida (viagem já despachada) não chama o gatilho.
 */
import { describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import { runNotificationSchemaMigrations } from '../../src/database/notification-migration.service.js'
import { createNfeXmlAutomaticDelivery } from '../../src/nfe-xml-delivery/application/send-automatic-nfe-xml.service.js'
import { createSendNfeXmlToClientUseCase } from '../../src/nfe-xml-delivery/application/send-nfe-xml-to-client.use-case.js'
import {
  createDrizzleNfeXmlAutomaticDocuments,
  createDrizzleNfeXmlDeliveryUnitOfWork,
} from '../../src/nfe-xml-delivery/infrastructure/drizzle-nfe-xml-delivery.repository.js'
import type { DispatchTripWriteInput } from '../../src/trips/application/dispatch-trip.use-case.js'
import { DrizzleTripRouteRepository } from '../../src/trips/infrastructure/drizzle-trip-route.repository.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const COMPANY_ID = '00000000-0000-4000-8000-000000349b01'
const USER_ID = '00000000-0000-4000-8000-000000349b11'
const TRIP_ID = '00000000-0000-4000-8000-000000349b21'
const IMPORT_ID = '00000000-0000-4000-8000-000000349b61'
const MARKED_WITH_EMAIL = '11111111000191'
const MARKED_WITHOUT_EMAIL = '22222222000191'
const NOT_MARKED = '33333333000191'

/** Vínculo, nota, objeto e cliente de cada caso. */
const CASES = [
  { key: 'a', taxId: MARKED_WITH_EMAIL, released: false, recipientEmail: null },
  { key: 'b', taxId: MARKED_WITHOUT_EMAIL, released: false, recipientEmail: null },
  { key: 'c', taxId: NOT_MARKED, released: false, recipientEmail: 'nota@cliente.test' },
  { key: 'd', taxId: MARKED_WITH_EMAIL, released: true, recipientEmail: null },
] as const

function idOf(prefix: string, key: string): string {
  return `00000000-0000-4000-8000-000000349${prefix}0${key === 'a' ? 1 : key === 'b' ? 2 : key === 'c' ? 3 : 4}`
}

function dispatchInput(): DispatchTripWriteInput {
  return {
    actorUserId: USER_ID,
    channel: 'backoffice',
    companyId: COMPANY_ID,
    documentsToLoad: [],
    forced: false,
    forceReason: null,
    hasRoute: true,
    leftBehind: [],
    onBehalfOfDriverId: null,
    tripId: TRIP_ID,
    unloadedDocumentIds: [],
  }
}

describe('envio automático do XML no despacho (spec 349 T2b, CA08)', () => {
  testWithPostgres(
    'despacho manda uma vez ao cliente marcado; sem e-mail fica "não enviado"; o resto não grava',
    async () => {
      await withDisposableDatabase(async (provider) => {
        await seed(provider)
        const automatic = createNfeXmlAutomaticDelivery({
          documents: createDrizzleNfeXmlAutomaticDocuments(provider.db),
          logger: {
            error: (message, metadata) => {
              throw new Error(`${message} ${JSON.stringify(metadata)}`)
            },
          },
          send: createSendNfeXmlToClientUseCase({
            clock: () => new Date(),
            findCurrentTripId: async () => null,
            newId: () => crypto.randomUUID(),
            unitOfWork: createDrizzleNfeXmlDeliveryUnitOfWork(provider.db),
          }),
        })
        const triggered: Promise<void>[] = []
        const repository = new DrizzleTripRouteRepository(provider.db, undefined, {
          afterDispatch: (input) => {
            triggered.push(automatic.onTripDispatched(input))
          },
        })

        const written = await repository.dispatch(dispatchInput())
        expect(written.tripStatus).toBe('dispatched')
        expect(triggered).toHaveLength(1)
        await Promise.all(triggered)

        const rows = await readDeliveries(provider)
        expect(rows).toEqual([
          {
            address: 'compras@cliente.test',
            channel: 'auto',
            reason: null,
            requested_by_user_id: null,
            requester_kind: 'automation',
            status: 'queued',
            trip_document_id: idOf('a', 'a'),
          },
          {
            address: null,
            channel: 'auto',
            reason: 'no_recipient',
            requested_by_user_id: null,
            requester_kind: 'automation',
            status: 'skipped',
            trip_document_id: idOf('a', 'b'),
          },
        ])
        const outbox = await provider.db.execute<{ count: string }>(
          sql`select count(*)::text as count from contractor_mail_outbox where company_id = ${COMPANY_ID}`,
        )
        expect(outbox[0]?.count).toBe('1')

        /** A corrida perdida (viagem já despachada) volta `unchanged` sem chamar o gatilho. */
        const again = await repository.dispatch(dispatchInput())
        expect(again.tripStatus).toBe('dispatched')
        expect(triggered).toHaveLength(1)

        /** Repetir o gatilho e o vínculo tardio da mesma nota devolvem o primeiro envio: nada novo. */
        await automatic.onTripDispatched({ companyId: COMPANY_ID, tripId: TRIP_ID })
        await automatic.onDocumentsLinked({
          companyId: COMPANY_ID,
          tripDocumentIds: [idOf('a', 'a'), idOf('a', 'b')],
          tripId: TRIP_ID,
        })
        expect(await readDeliveries(provider)).toEqual(rows)
      })
    },
  )
})

async function readDeliveries(provider: TestDatabase) {
  return provider.db.execute<{
    address: null | string
    channel: string
    reason: null | string
    requested_by_user_id: null | string
    requester_kind: string
    status: string
    trip_document_id: string
  }>(
    sql`select trip_document_id, address, channel, requester_kind, requested_by_user_id, status, reason
        from nfe_xml_deliveries where company_id = ${COMPANY_ID} order by trip_document_id`,
  )
}

async function seed(provider: TestDatabase): Promise<void> {
  const db = provider.db
  await db.execute(sql`insert into companies (id, status) values (${COMPANY_ID}, 'active')`)
  await db.execute(sql`insert into identity_users (id, status) values (${USER_ID}, 'active')`)
  await db.execute(
    sql`insert into user_company_memberships (id, user_id, company_id, status)
        values (gen_random_uuid(), ${USER_ID}, ${COMPANY_ID}, 'active')`,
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
        values (${IMPORT_ID}, ${COMPANY_ID}, 'corr', 'idem-349b', 'fp-349b', ${USER_ID}, 'upload', 'completed', 4)`,
  )
  await db.execute(
    sql`insert into trips (id, company_id, status) values (${TRIP_ID}, ${COMPANY_ID}, 'loading')`,
  )
  for (const [taxId, needs] of [
    [MARKED_WITH_EMAIL, true],
    [MARKED_WITHOUT_EMAIL, true],
    [NOT_MARKED, false],
  ] as const) {
    await db.execute(
      sql`insert into delivery_clients (company_id, tax_id, needs_nfe_xml) values (${COMPANY_ID}, ${taxId}, ${needs})`,
    )
  }
  await db.execute(
    sql`insert into delivery_client_contacts (company_id, tax_id, purpose, address, label, created_by_kind, created_by_user_id)
        values (${COMPANY_ID}, ${MARKED_WITH_EMAIL}, 'nfe_xml', 'compras@cliente.test', 'Compras', 'office', ${USER_ID})`,
  )
  for (const [index, item] of CASES.entries()) {
    const objectId = idOf('c', item.key)
    const documentId = idOf('b', item.key)
    const sha = String(index + 1).repeat(64)
    const number = String(5000 + index)
    await db.execute(
      sql`insert into stored_objects (id, company_id, provider, bucket, object_key, mime_type, size_bytes, sha256, status, purpose)
          values (${objectId}, ${COMPANY_ID}, 'minio', 'transportada-private', ${`tenants/${COMPANY_ID}/nfe/${item.key}.xml`},
            'application/xml', 2048, ${sha}, 'final', 'nfe_document')`,
    )
    await db.execute(
      sql`insert into nfe_documents (id, company_id, import_id, access_key, model, series, number, issued_at,
            operation_nature, operation_type, products_value, total_value, status, authorization_protocol,
            source, xml_object_id, xml_sha256, created_by_user_id, recipient_email)
          values (${documentId}, ${COMPANY_ID}, ${IMPORT_ID}, ${`352612123456780001905500100000${number}1000050000`.slice(0, 44)},
            '55', '1', ${number}, '2026-11-30T12:00:00Z', 'Venda', '1', '100.0000', '100.0000', 'authorized',
            '135260000000001', 'upload', ${objectId}, ${sha}, ${USER_ID}, ${item.recipientEmail})`,
    )
    await db.execute(
      sql`insert into nfe_participants (company_id, document_id, role, tax_id, legal_name)
          values (${COMPANY_ID}, ${documentId}, 'emitter', '99888777000166', 'Indústria'),
                 (${COMPANY_ID}, ${documentId}, 'recipient', ${item.taxId}, 'Mercado')`,
    )
    await db.execute(
      sql`insert into trip_documents (id, company_id, trip_id, nfe_document_id, separation_status, released_at)
          values (${idOf('a', item.key)}, ${COMPANY_ID}, ${TRIP_ID}, ${documentId}, 'loaded',
            ${item.released ? sql`now()` : null})`,
    )
  }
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
    namePrefix: 'transportada_349_t2b',
    open: (connectionString) => createDrizzleProvider({ connection: connectionString }),
    operation,
  })
}
