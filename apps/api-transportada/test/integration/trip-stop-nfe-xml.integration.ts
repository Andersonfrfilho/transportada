/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T4 (D2) contra Postgres real: o override do "precisa do XML" por parada — leitura com o cadastro do cliente,
 * gravação com e-mails do cadastro e digitados, "guardar no cadastro" (marca + e-mail novo no limite de 10), recusa de
 * contato de outro cliente, viagem que já saiu e outra empresa.
 */
import { describe, expect, test } from 'bun:test'
import { and, eq } from 'drizzle-orm'

import {
  deliveryClientContacts,
  deliveryClients,
  nfeParticipants,
  tripDocuments,
  tripStopNfeXmlRecipients,
  trips,
} from '../../src/database/database.schema.js'
import { DrizzleTripStopNfeXmlRepository } from '../../src/nfe-xml-delivery/infrastructure/drizzle-trip-stop-nfe-xml.repository.js'
import { DELIVERY_CLIENT_EMAIL_MAX_PER_PURPOSE } from '../../src/shared/delivery-client-email.constant.js'
import { seedRaceTrip, withRaceDatabase } from '../fixtures/trip-dispatch-race.fixture.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test
const TEST_TIMEOUT_MS = 60_000
const TAX_ID = '98765432000110'

async function seedStop(race: Parameters<Parameters<typeof withRaceDatabase>[1]>[0]) {
  const trip = await seedRaceTrip(race.database, { documentCount: 1 })
  const { db } = race.database
  const [link] = await db
    .select({
      id: tripDocuments.id,
      nfeDocumentId: tripDocuments.nfeDocumentId,
      stopId: tripDocuments.stopId,
    })
    .from(tripDocuments)
    .where(eq(tripDocuments.id, trip.tripDocumentIds[0] ?? ''))
  if (link === undefined || link.nfeDocumentId === null) throw new Error('EXPECTED_LINK')
  await db
    .update(nfeParticipants)
    .set({ taxId: TAX_ID })
    .where(
      and(
        eq(nfeParticipants.documentId, link.nfeDocumentId),
        eq(nfeParticipants.role, 'recipient'),
      ),
    )
  await db
    .insert(deliveryClients)
    .values({ companyId: trip.companyId, displayName: 'Loja Teste', taxId: TAX_ID })
  if (link.stopId === null) throw new Error('EXPECTED_STOP')
  const stop = { id: link.stopId }
  const actor = { companyId: trip.companyId, correlationId: 'corr-349-t4', userId: trip.userId }
  return { actor, db, repository: new DrizzleTripStopNfeXmlRepository(db), stopId: stop.id, trip }
}

describe('XML por parada contra Postgres (spec 349 T4)', () => {
  testWithPostgres(
    'lê o cadastro, grava o override com e-mail digitado e guarda no cadastro',
    async () => {
      await withRaceDatabase(databaseUrl as string, async (race) => {
        const world = await seedStop(race)
        const { actor, db, repository, stopId, trip } = world
        await db
          .update(deliveryClients)
          .set({ needsNfeXml: true })
          .where(eq(deliveryClients.taxId, TAX_ID))
        await db.insert(deliveryClientContacts).values({
          address: 'cadastro@loja.test',
          companyId: trip.companyId,
          createdByKind: 'office',
          createdByUserId: trip.userId,
          purpose: 'nfe_xml',
          taxId: TAX_ID,
        })

        const [read] =
          (await repository.listByTrip({ companyId: trip.companyId, tripId: trip.tripId })) ?? []
        expect(read).toMatchObject({
          clientName: 'Loja Teste',
          clientNeedsNfeXml: true,
          effectiveRequired: true,
          required: null,
          stopId,
          stopRecipients: [],
        })
        expect(read?.clientRecipients).toHaveLength(1)
        expect(read?.clientRecipients[0]?.addressMasked).not.toContain('cadastro@loja.test')

        const saved = await repository.save({
          actor,
          stopId,
          tripId: trip.tripId,
          values: {
            addresses: ['Novo@Loja.test'],
            contactIds: [read?.clientRecipients[0]?.contactId ?? ''],
            keepRecipientIds: [],
            required: false,
            saveToClient: true,
          },
        })
        expect(saved).toMatchObject({
          clientNeedsNfeXml: false,
          effectiveRequired: false,
          required: false,
        })
        expect(saved?.stopRecipients).toHaveLength(2)
        expect(JSON.stringify(saved)).not.toContain('Novo@Loja.test')
        const contacts = await db
          .select({ address: deliveryClientContacts.address })
          .from(deliveryClientContacts)
          .where(eq(deliveryClientContacts.taxId, TAX_ID))
        expect(contacts.map((row) => row.address).sort()).toEqual([
          'Novo@Loja.test',
          'cadastro@loja.test',
        ])

        // Regravar mantendo a linha digitada (o endereço nunca volta em claro) e trocando o resto.
        const again = await repository.save({
          actor,
          stopId,
          tripId: trip.tripId,
          values: {
            addresses: ['outro@loja.test'],
            contactIds: [],
            keepRecipientIds: (saved?.stopRecipients ?? [])
              .filter((row) => row.contactId === null)
              .map((row) => row.id),
            required: true,
            saveToClient: false,
          },
        })
        expect(again?.stopRecipients).toHaveLength(2)
        expect(again?.stopRecipients.map((row) => row.id)).toContain(
          (saved?.stopRecipients ?? []).find((row) => row.contactId === null)?.id,
        )

        const cleared = await repository.save({
          actor,
          stopId,
          tripId: trip.tripId,
          values: {
            addresses: [],
            contactIds: [],
            keepRecipientIds: [],
            required: null,
            saveToClient: false,
          },
        })
        expect(cleared?.required).toBeNull()
        expect(cleared?.stopRecipients).toEqual([])
        expect(await db.select().from(tripStopNfeXmlRecipients)).toHaveLength(0)
      })
    },
    TEST_TIMEOUT_MS,
  )

  testWithPostgres(
    'recusa contato de outro cliente, viagem que saiu e respeita o limite do cadastro',
    async () => {
      await withRaceDatabase(databaseUrl as string, async (race) => {
        const { actor, db, repository, stopId, trip } = await seedStop(race)
        await db.insert(deliveryClients).values({
          companyId: trip.companyId,
          displayName: 'Outro',
          taxId: '11222333000181',
        })
        const [foreign] = await db
          .insert(deliveryClientContacts)
          .values({
            address: 'x@outro.test',
            companyId: trip.companyId,
            createdByKind: 'office',
            createdByUserId: trip.userId,
            purpose: 'nfe_xml',
            taxId: '11222333000181',
          })
          .returning({ id: deliveryClientContacts.id })
        await expect(
          repository.save({
            actor,
            stopId,
            tripId: trip.tripId,
            values: {
              addresses: [],
              contactIds: [foreign?.id ?? ''],
              keepRecipientIds: [],
              required: true,
              saveToClient: false,
            },
          }),
        ).rejects.toMatchObject({ code: 'TRIP_STOP_NFE_XML_CONTACT_INVALID' })

        await db.insert(deliveryClientContacts).values(
          Array.from({ length: DELIVERY_CLIENT_EMAIL_MAX_PER_PURPOSE }, (_, index) => ({
            address: `c${index}@loja.test`,
            companyId: trip.companyId,
            createdByKind: 'office' as const,
            createdByUserId: trip.userId,
            purpose: 'nfe_xml' as const,
            taxId: TAX_ID,
          })),
        )
        await expect(
          repository.save({
            actor,
            stopId,
            tripId: trip.tripId,
            values: {
              addresses: ['extra@loja.test'],
              contactIds: [],
              keepRecipientIds: [],
              required: true,
              saveToClient: true,
            },
          }),
        ).rejects.toMatchObject({ code: 'DELIVERY_CLIENT_EMAIL_LIMIT_REACHED' })
        expect(await db.select().from(tripStopNfeXmlRecipients)).toHaveLength(0)

        await db.update(trips).set({ status: 'dispatched' }).where(eq(trips.id, trip.tripId))
        await expect(
          repository.save({
            actor,
            stopId,
            tripId: trip.tripId,
            values: {
              addresses: [],
              contactIds: [],
              keepRecipientIds: [],
              required: true,
              saveToClient: false,
            },
          }),
        ).rejects.toMatchObject({ code: 'TRIP_STOP_NFE_XML_TRIP_CLOSED' })
      })
    },
    TEST_TIMEOUT_MS,
  )

  testWithPostgres(
    'parada de outra empresa é ausência',
    async () => {
      await withRaceDatabase(databaseUrl as string, async (race) => {
        const { actor, repository, stopId, trip } = await seedStop(race)
        const otherCompany = crypto.randomUUID()

        expect(
          await repository.save({
            actor: { ...actor, companyId: otherCompany },
            stopId,
            tripId: trip.tripId,
            values: {
              addresses: [],
              contactIds: [],
              keepRecipientIds: [],
              required: true,
              saveToClient: false,
            },
          }),
        ).toBeNull()
        expect(
          await repository.listByTrip({ companyId: otherCompany, tripId: trip.tripId }),
        ).toBeNull()
      })
    },
    TEST_TIMEOUT_MS,
  )
})
