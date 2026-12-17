/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.4 — `offered -> expired` quando a oferta de fatura vence. Só um banco de verdade prova que o UPDATE é condicional
 * (oferta viva, `accepted` e `expired` ficam como estão), da empresa do contexto e repetível.
 */
import { describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { eq } from 'drizzle-orm'

import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companies,
  identityUsers,
  userCompanyMemberships,
  whatsAppCommandRequests,
} from '../../src/database/database.schema.js'
import { DrizzleWhatsAppCommandRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-whatsapp-command.repository.js'
import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

const HOUR_MS = 3_600_000
const GROUP_JID = '120363000000000355@g.us'

type OfferStatus = 'accepted' | 'declined' | 'expired' | 'offered' | null

describe('expirar ofertas de fatura vencidas (spec 355 T4.4)', () => {
  testWithPostgres('só a oferta offered vencida vira expired; o resto fica como está', async () => {
    await withDisposableDatabase(async ({ db }) => {
      const now = new Date()
      const world = await seedWorld(db)
      const past = new Date(now.getTime() - HOUR_MS)
      const future = new Date(now.getTime() + HOUR_MS)
      const stale = await seedRequest(db, world, { expiresAt: past, status: 'offered' })
      const alive = await seedRequest(db, world, { expiresAt: future, status: 'offered' })
      const boundary = await seedRequest(db, world, { expiresAt: now, status: 'offered' })
      const accepted = await seedRequest(db, world, { expiresAt: past, status: 'accepted' })
      const alreadyExpired = await seedRequest(db, world, { expiresAt: past, status: 'expired' })
      const metaDirect = await seedRequest(db, world, { channel: 'meta_direct', status: null })

      const expired = await new DrizzleWhatsAppCommandRepository(db).expireBillingOffers({
        companyId: world.companyId,
        now,
      })

      expect(expired).toBe(1)
      expect(await offerOf(db, stale)).toBe('expired')
      expect(await offerOf(db, alive)).toBe('offered')
      expect(await offerOf(db, boundary)).toBe('offered')
      expect(await offerOf(db, accepted)).toBe('accepted')
      expect(await offerOf(db, alreadyExpired)).toBe('expired')
      expect(await offerOf(db, metaDirect)).toBeNull()
      // O pedido segue liquidado: só a oferta muda de estado.
      expect(await statusOf(db, stale)).toBe('settled')
    })
  })

  testWithPostgres(
    'repetir não faz nada: a segunda passada devolve zero e não mexe em updated_at',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const now = new Date()
        const world = await seedWorld(db)
        const stale = await seedRequest(db, world, {
          expiresAt: new Date(now.getTime() - HOUR_MS),
          status: 'offered',
        })
        const repository = new DrizzleWhatsAppCommandRepository(db)

        expect(await repository.expireBillingOffers({ companyId: world.companyId, now })).toBe(1)
        const [first] = await db
          .select({ updatedAt: whatsAppCommandRequests.updatedAt })
          .from(whatsAppCommandRequests)
          .where(eq(whatsAppCommandRequests.id, stale))
        const later = new Date(now.getTime() + 5 * 60_000)
        expect(
          await repository.expireBillingOffers({ companyId: world.companyId, now: later }),
        ).toBe(0)
        const [second] = await db
          .select({ updatedAt: whatsAppCommandRequests.updatedAt })
          .from(whatsAppCommandRequests)
          .where(eq(whatsAppCommandRequests.id, stale))

        expect(second?.updatedAt.getTime()).toBe(first?.updatedAt.getTime())
        expect(await offerOf(db, stale)).toBe('expired')
      })
    },
  )

  testWithPostgres(
    'tenant: expirar a empresa A nunca toca a oferta vencida da empresa B',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const now = new Date()
        const past = new Date(now.getTime() - HOUR_MS)
        const worldA = await seedWorld(db)
        const worldB = await seedWorld(db)
        const ofA = await seedRequest(db, worldA, { expiresAt: past, status: 'offered' })
        const ofB = await seedRequest(db, worldB, { expiresAt: past, status: 'offered' })

        const expired = await new DrizzleWhatsAppCommandRepository(db).expireBillingOffers({
          companyId: worldA.companyId,
          now,
        })

        expect(expired).toBe(1)
        expect(await offerOf(db, ofA)).toBe('expired')
        expect(await offerOf(db, ofB)).toBe('offered')
      })
    },
  )
})

type World = { readonly companyId: string; readonly membershipId: string; readonly userId: string }

async function seedWorld(db: TestDatabase['db']): Promise<World> {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  await db.insert(companies).values({ id: companyId, status: 'active' })
  await db.insert(identityUsers).values({ id: userId })
  const [membership] = await db
    .insert(userCompanyMemberships)
    .values({ companyId, userId })
    .returning({ id: userCompanyMemberships.id })
  if (membership === undefined) throw new Error('membership expected')
  return { companyId, membershipId: membership.id, userId }
}

async function seedRequest(
  db: TestDatabase['db'],
  world: World,
  input: {
    readonly channel?: 'evolution_group' | 'meta_direct'
    readonly expiresAt?: Date
    readonly status: OfferStatus
  },
): Promise<string> {
  const id = crypto.randomUUID()
  const group = input.channel !== 'meta_direct'
  await db.insert(whatsAppCommandRequests).values({
    actorUserId: world.userId,
    billingOfferExpiresAt: input.expiresAt ?? null,
    billingOfferStatus: input.status,
    channel: group ? 'evolution_group' : 'meta_direct',
    classification: [],
    companyId: world.companyId,
    confirmedAt: new Date(),
    expiresAt: new Date(Date.now() + HOUR_MS),
    groupJid: group ? GROUP_JID : null,
    id,
    kind: 'document_issuance',
    membershipId: world.membershipId,
    previewSha256: 'e'.repeat(64),
    requesterPhone: group ? '5516999991234' : null,
    selection: [],
    settledAt: new Date(),
    status: 'settled',
  })
  return id
}

async function offerOf(db: TestDatabase['db'], id: string): Promise<OfferStatus> {
  const [row] = await db
    .select({ status: whatsAppCommandRequests.billingOfferStatus })
    .from(whatsAppCommandRequests)
    .where(eq(whatsAppCommandRequests.id, id))
  return row?.status ?? null
}

async function statusOf(db: TestDatabase['db'], id: string): Promise<string | undefined> {
  const [row] = await db
    .select({ status: whatsAppCommandRequests.status })
    .from(whatsAppCommandRequests)
    .where(eq(whatsAppCommandRequests.id, id))
  return row?.status
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_offerexp',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) => createDrizzleProvider({ connection: connectionString }),
    operation,
  })
}
