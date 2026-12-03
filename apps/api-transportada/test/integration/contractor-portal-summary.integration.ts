/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 353 — resumo e lista do portal contra Postgres: contagem no banco sobre todas as notas do
 * período, nota em andamento sempre visível, ordem priorizada e paginação por cursor.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import { createReadContractorDeliveryPageUseCase } from '../../src/contractor-portal/application/read-contractor-delivery-page.use-case.js'
import { createReadContractorDeliverySummaryUseCase } from '../../src/contractor-portal/application/read-contractor-delivery-summary.use-case.js'
import { decodeContractorDeliveryCursor } from '../../src/contractor-portal/domain/contractor-delivery-cursor.policy.js'
import { resolveContractorDeliveryPeriod } from '../../src/contractor-portal/domain/contractor-delivery-period.policy.js'
import { DrizzleContractorPortalRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companies,
  contractorPortalBindings,
  contractors,
  fleetVehicles,
  identityUsers,
  nfeDocuments,
  nfeImports,
  nfeParticipants,
  storedObjects,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import { tripDocuments, tripStops, trips } from '../../src/database/trip.schema.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const NOW = new Date('2026-12-02T12:00:00.000Z')
const OWN_TAX_ID = '30290856000160'
const OTHER_TAX_ID = '12345678000190'

type Seed = {
  readonly deliveredAt?: string
  readonly estimatedArrivalAt?: string
  readonly issuedAt: string
  readonly key: string
  readonly separation?: 'delivered' | 'loaded' | 'returned'
  readonly tax?: string
  readonly tripStatus?: 'dispatched' | 'draft'
}

const SEEDS: readonly Seed[] = [
  {
    estimatedArrivalAt: '2026-12-01T10:00:00Z',
    issuedAt: '2026-06-01T06:00:00Z',
    key: 'A',
    separation: 'loaded',
    tripStatus: 'dispatched',
  },
  { issuedAt: '2026-12-01T06:00:00Z', key: 'B' },
  { issuedAt: '2026-06-01T06:00:00Z', key: 'C' },
  {
    deliveredAt: '2026-11-20T10:00:00Z',
    estimatedArrivalAt: '2026-11-19T10:00:00Z',
    issuedAt: '2026-11-10T06:00:00Z',
    key: 'D',
    separation: 'delivered',
    tripStatus: 'dispatched',
  },
  {
    deliveredAt: '2026-05-01T10:00:00Z',
    issuedAt: '2026-04-20T06:00:00Z',
    key: 'E',
    separation: 'delivered',
    tripStatus: 'dispatched',
  },
  {
    deliveredAt: '2026-11-15T10:00:00Z',
    estimatedArrivalAt: '2026-11-16T10:00:00Z',
    issuedAt: '2026-10-01T06:00:00Z',
    key: 'F',
    separation: 'delivered',
    tripStatus: 'dispatched',
  },
  { issuedAt: '2026-11-25T06:00:00Z', key: 'G', separation: 'returned', tripStatus: 'dispatched' },
  {
    issuedAt: '2026-12-01T06:00:00Z',
    key: 'H',
    separation: 'loaded',
    tax: OTHER_TAX_ID,
    tripStatus: 'dispatched',
  },
  { issuedAt: '2026-12-01T07:00:00Z', key: 'I', separation: 'loaded', tripStatus: 'draft' },
]

describe('o resumo e a lista do portal contra Postgres (spec 353)', () => {
  testWithPostgres(
    'conta no banco todas as notas do período, e a nota em andamento fica',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seed(database)
        const period = resolveContractorDeliveryPeriod({}, NOW)
        if (period === null) throw new Error('period')
        const summarize = createReadContractorDeliverySummaryUseCase({
          clock: () => NOW,
          repository: new DrizzleContractorPortalRepository(database.db),
        })

        const summary = await summarize({ context: world.context, period })

        // A, B, D, F, G, I: C (aguardando antiga) e E (entregue antiga) ficam de fora; H é do vizinho.
        expect(summary).toMatchObject({
          delivered: 2,
          inTransit: 1,
          late: 2,
          openOccurrences: 0,
          returned: 1,
          total: 6,
          waiting: 2,
        })
        // D (10 dias e 4 h) e F (45 dias e 4 h): só as entregues com os dois carimbos contam.
        expect(summary.times.stages.issuedToDelivered).toEqual({ hours: 664, samples: 2 })
        expect(summary.times.stages.issuedToSeparated).toEqual({ hours: null, samples: 0 })
        expect(summary.times.onTime).toBe(1)
        expect(Object.keys(summary.times.value).sort()).toEqual(['delivered', 'inTransit', 'total'])
        expect(summary.times.withEstimate).toBe(2)
        expect(summary.times.daily).toEqual([
          { day: '2026-11-15', delivered: 1 },
          { day: '2026-11-20', delivered: 1 },
        ])
        // A (previsão vencida), B e I (emitidas + média de 664 h): I é a última a concluir.
        expect(summary.times.forecast).toEqual({
          completesBy: '2026-12-28T23:00:00.000Z',
          open: 3,
          overdue: 1,
          remainingHours: expect.any(Number),
          withForecast: 3,
        })
      })
    },
  )

  testWithPostgres(
    'a lista usa o mesmo período, prioriza o andamento e pagina por cursor',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seed(database)
        const period = resolveContractorDeliveryPeriod({}, NOW)
        if (period === null) throw new Error('period')
        const repository = new DrizzleContractorPortalRepository(database.db)
        const scope = await repository.resolveScope({ context: world.context })
        const numbers: string[] = []
        let after = undefined as ReturnType<typeof decodeContractorDeliveryCursor> | undefined
        let pages = 0

        do {
          const page = await repository.listDeliveryPage({
            after: after ?? undefined,
            context: world.context,
            limit: 2,
            now: NOW,
            period,
            scope,
          })
          numbers.push(...page.deliveries.map((delivery) => delivery.number))
          after = page.last
          pages += 1
        } while (after !== undefined && pages < 10)

        // em andamento (I, A), aguardando (B), fechadas por emissão desc (G, D, F)
        expect(numbers).toEqual(
          ['I', 'A', 'B', 'G', 'D', 'F'].map((key) => world.numbers[key] ?? ''),
        )
        expect(pages).toBe(3)

        const usecase = createReadContractorDeliveryPageUseCase({ repository })
        const first = await usecase({ after: undefined, context: world.context, period })
        expect(first.nextCursor).toBeNull()
      })
    },
  )

  testWithPostgres('a situação e a busca filtram no servidor, antes da paginação', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seed(database)
      const period = resolveContractorDeliveryPeriod({}, NOW)
      if (period === null) throw new Error('period')
      const repository = new DrizzleContractorPortalRepository(database.db)
      const scope = await repository.resolveScope({ context: world.context })
      const list = (filter: { status?: 'delivered' | 'returned' | 'transit'; search?: string }) =>
        repository.listDeliveryPage({
          after: undefined,
          context: world.context,
          limit: 50,
          now: NOW,
          period,
          scope,
          ...filter,
        })

      expect((await list({ status: 'delivered' })).deliveries).toHaveLength(2)
      expect((await list({ status: 'returned' })).deliveries).toHaveLength(1)
      expect((await list({ status: 'transit' })).deliveries).toHaveLength(1)
      expect((await list({ search: '%' })).deliveries).toHaveLength(0)
    })
  })

  testWithPostgres('o período maior alcança a nota antiga, e o vizinho nunca aparece', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seed(database)
      const period = resolveContractorDeliveryPeriod({ from: '2026-01-01', to: '2026-12-02' }, NOW)
      if (period === null) throw new Error('period')
      const summarize = createReadContractorDeliverySummaryUseCase({
        clock: () => NOW,
        repository: new DrizzleContractorPortalRepository(database.db),
      })

      const summary = await summarize({ context: world.context, period })

      expect(summary.total).toBe(8)
    })
  })
})

async function seed(database: TestDatabase) {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  const contractorId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()
  const tripId = crypto.randomUUID()
  const draftTripId = crypto.randomUUID()
  const numbers: Record<string, string> = {}

  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: membershipId, status: 'active', userId })
  await database.db
    .insert(contractors)
    .values({ companyId, displayName: 'Contratante', id: contractorId, taxId: OWN_TAX_ID })
  await database.db
    .insert(contractorPortalBindings)
    .values({ companyId, contractorId, id: crypto.randomUUID(), membershipId })
  await database.db.insert(fleetVehicles).values({
    companyId,
    id: vehicleId,
    plate: 'GCQ8E47',
    role: 'traction',
    state: 'SP',
    vehicleType: 'tractor_unit',
  })
  await database.db.insert(trips).values([
    { companyId, id: tripId, status: 'dispatched', vehicleId },
    { companyId, id: draftTripId, status: 'draft', vehicleId },
  ])
  await database.db.insert(nfeImports).values({
    companyId,
    correlationId: 'correlation-summary',
    id: importId,
    idempotencyKey: 'summary',
    requestFingerprint: 'fingerprint-summary',
    requestedByUserId: userId,
    source: 'upload',
    status: 'completed',
  })

  for (const [index, item] of SEEDS.entries()) {
    const documentId = crypto.randomUUID()
    const xmlObjectId = crypto.randomUUID()
    const number = `95${String(index).padStart(4, '0')}`
    numbers[item.key] = number
    await database.db.insert(storedObjects).values({
      bucket: 'integration',
      companyId,
      id: xmlObjectId,
      mimeType: 'application/xml',
      objectKey: `nfe/summary-${number}.xml`,
      provider: 's3',
      purpose: 'nfe_document',
      sha256: String(index + 1).repeat(64),
      sizeBytes: 100n,
      status: 'final',
    })
    await database.db.insert(nfeDocuments).values({
      accessKey: `35${String(index).padStart(2, '0')}${'7'.repeat(40)}`,
      authorizationProtocol: `protocol-${number}`,
      companyId,
      createdByUserId: userId,
      freightValue: '0.0000',
      id: documentId,
      importId,
      issuedAt: new Date(item.issuedAt),
      model: '55',
      number,
      operationNature: 'Venda',
      operationType: '1',
      productsValue: '1000.0000',
      series: '1',
      source: 'upload',
      status: 'authorized',
      totalValue: '1000.0000',
      xmlObjectId,
      xmlSha256: String(index + 1).repeat(64),
    })
    await database.db.insert(nfeParticipants).values({
      companyId,
      documentId,
      id: crypto.randomUUID(),
      legalName: 'Participante',
      role: 'recipient',
      taxId: item.tax ?? OWN_TAX_ID,
    })
    if (item.separation === undefined) continue

    const currentTripId = item.tripStatus === 'draft' ? draftTripId : tripId
    const stopId = crypto.randomUUID()
    if (item.estimatedArrivalAt !== undefined) {
      await database.db.insert(tripStops).values({
        addressKey: `stop-${number}`,
        companyId,
        estimatedArrivalAt: new Date(item.estimatedArrivalAt),
        id: stopId,
        label: 'Parada',
        sequence: BigInt(index + 1),
        tripId: currentTripId,
      })
    }
    await database.db.insert(tripDocuments).values({
      companyId,
      id: crypto.randomUUID(),
      nfeDocumentId: documentId,
      separationStatus: item.separation,
      tripId: currentTripId,
      ...(item.estimatedArrivalAt === undefined ? {} : { stopId }),
      ...(item.deliveredAt === undefined ? {} : { deliveredAt: new Date(item.deliveredAt) }),
      ...(item.separation === 'returned'
        ? { returnReason: 'Recusa', returnedAt: new Date('2026-11-26T10:00:00Z') }
        : {}),
    })
  }

  return {
    companyId,
    context: { companyId, membershipId, userId } as unknown as CompanyContext,
    numbers,
  }
}

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_353_${crypto.randomUUID().replaceAll('-', '')}`
  const url = new URL(databaseUrl)
  url.pathname = `/${name}`
  url.search = ''
  try {
    // Disposable database identifiers cannot be parameterized.
    await admin.unsafe(`create database "${name}"`)
    await runDatabaseMigrations({ connectionString: url.toString() })
    shared = { database: createDrizzleProvider({ connection: url.toString() }), name }
  } finally {
    await admin.close({ timeout: 0 })
  }
}, 60_000)

afterAll(async () => {
  if (databaseUrl === undefined || shared === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  try {
    await shared.database.close()
    await admin.unsafe(`drop database if exists "${shared.name}" with (force)`)
  } finally {
    await admin.close({ timeout: 0 })
  }
})

async function withSharedDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (shared === undefined) throw new Error('A PostgreSQL test URL is required')
  await operation(shared.database)
}
