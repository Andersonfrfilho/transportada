/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T2.1 — os recortes do relatório contra Postgres: linhas + "Outros" = total do resumo, período anterior
 * no mesmo eixo, motivo normalizado sem acento/caixa/espaço, "pararam de comprar" pelo N da empresa, valores como
 * `numeric` e o vizinho nunca visível.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import { normalizeReturnReasonKey } from '../../src/contractor-portal/domain/contractor-delivery-breakdown.policy.js'
import { resolveContractorDeliveryPeriod } from '../../src/contractor-portal/domain/contractor-delivery-period.policy.js'
import {
  listStoppedRecipients,
  listTopRecipients,
  summarizeDeliveredValueByMonth,
  summarizeDeliveredValueByWeek,
  summarizeDeliveryHoursByCity,
  summarizeOnTimeByCity,
  summarizeOnTimeByRecipient,
  summarizeReturnsByReason,
  summarizeReturnsByRecipient,
} from '../../src/contractor-portal/infrastructure/contractor-delivery-breakdown.query.js'
import { summarizeContractorDeliveries } from '../../src/contractor-portal/infrastructure/contractor-delivery-summary.query.js'
import { DrizzleContractorPortalRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companies,
  contractorPortalBindings,
  contractors,
  fleetVehicles,
  identityUsers,
  nfeAddresses,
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
const NEIGHBOR_TAX_ID = '12345678000190'
const DECIMAL_PATTERN = /^-?\d+\.\d{2}$/u

type Seed = {
  readonly city: string
  readonly deliveredAt?: string
  readonly emitterTax?: string
  readonly estimatedArrivalAt?: string
  readonly issuedAt: string
  readonly loadedAt?: string
  readonly recipientName: string
  readonly recipientTax: string
  readonly returnReason?: string
  readonly separation: 'delivered' | 'returned'
  readonly state: string
  readonly value: string
}

function note(
  overrides: Partial<Seed> & Pick<Seed, 'issuedAt' | 'recipientName' | 'recipientTax'>,
): Seed {
  return { city: 'Campinas', separation: 'delivered', state: 'SP', value: '100.00', ...overrides }
}

const AURORA = {
  city: 'Ribeirão Preto',
  recipientName: 'Mercado Aurora',
  recipientTax: '11111111000191',
}
const SOL = { recipientName: 'Padaria Sol', recipientTax: '22222222000192' }
const LUA = { recipientName: 'Loja Lua', recipientTax: '33333333000193' }

const MAIN_SEEDS: readonly Seed[] = [
  note({
    ...AURORA,
    deliveredAt: '2026-11-10T10:00:00Z',
    estimatedArrivalAt: '2026-11-12T10:00:00Z',
    issuedAt: '2026-11-05T06:00:00Z',
    loadedAt: '2026-11-09T10:00:00Z',
    value: '1000.50',
  }),
  note({
    ...AURORA,
    deliveredAt: '2026-11-20T10:00:00Z',
    estimatedArrivalAt: '2026-11-19T10:00:00Z',
    issuedAt: '2026-11-18T06:00:00Z',
    value: '500.25',
  }),
  note({
    ...SOL,
    deliveredAt: '2026-11-15T10:00:00Z',
    issuedAt: '2026-11-12T06:00:00Z',
    value: '300.00',
  }),
  note({
    ...SOL,
    issuedAt: '2026-11-13T06:00:00Z',
    returnReason: 'Recusa do cliente',
    separation: 'returned',
    value: '200.10',
  }),
  note({
    ...LUA,
    issuedAt: '2026-11-14T06:00:00Z',
    returnReason: 'recusa do cliente ',
    separation: 'returned',
    value: '50.00',
  }),
  note({
    ...LUA,
    issuedAt: '2026-11-14T07:00:00Z',
    returnReason: 'Endereço  não localizado',
    separation: 'returned',
    value: '20.05',
  }),
  note({
    ...LUA,
    issuedAt: '2026-11-14T08:00:00Z',
    returnReason: 'endereco nao localizado',
    separation: 'returned',
    value: '30.15',
  }),
  note({
    ...LUA,
    issuedAt: '2026-11-14T09:00:00Z',
    returnReason: '   ',
    separation: 'returned',
    value: '5.00',
  }),
  // Período anterior (mesmo tamanho): entra só na comparação.
  note({
    ...AURORA,
    deliveredAt: '2026-10-10T10:00:00Z',
    issuedAt: '2026-10-05T06:00:00Z',
    value: '400.00',
  }),
  // Pediu e parou: última nota em setembro.
  note({
    deliveredAt: '2026-09-05T10:00:00Z',
    issuedAt: '2026-09-01T06:00:00Z',
    recipientName: 'Casa Velha',
    recipientTax: '44444444000194',
  }),
  // Do vizinho: nada disto pode aparecer.
  note({
    city: 'Vizinha',
    deliveredAt: '2026-11-12T10:00:00Z',
    emitterTax: NEIGHBOR_TAX_ID,
    issuedAt: '2026-11-11T06:00:00Z',
    recipientName: 'Cliente do Vizinho',
    recipientTax: '99999999000199',
    state: 'RJ',
    value: '9999.00',
  }),
]

const FILLER_SEEDS: readonly Seed[] = Array.from({ length: 53 }, (_, index) =>
  note({
    city: `Cidade ${String(index).padStart(2, '0')}`,
    deliveredAt: '2026-11-10T10:00:00Z',
    issuedAt: '2026-11-05T06:00:00Z',
    recipientName: `Cliente ${String(index).padStart(2, '0')}`,
    // Raiz do CNPJ própria de cada cliente (o relatório agrupa pelos 8 primeiros dígitos).
    recipientTax: `${String(60_000_000 + index)}000100`,
    value: '10.00',
  }),
)

describe('os recortes do relatório contra Postgres (spec 354 T2.1)', () => {
  testWithPostgres(
    'no prazo por cidade e por cliente usa a regra da 353 e fecha com o resumo',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seed(database, MAIN_SEEDS)

        const byCity = await summarizeOnTimeByCity(database.db, world.input)
        const byRecipient = await summarizeOnTimeByRecipient(database.db, world.input)

        expect(byCity.others).toBeNull()
        expect(
          byCity.rows.map((row) => [
            row.label,
            row.delivered,
            row.withEstimate,
            row.onTime,
            row.onTimePercent,
          ]),
        ).toEqual([
          ['Ribeirão Preto/SP', 2, 2, 1, 50],
          ['Campinas/SP', 1, 0, 0, null],
        ])
        expect(
          byRecipient.rows.map((row) => [row.label, row.delivered, row.onTimePercent]),
        ).toEqual([
          ['Mercado Aurora', 2, 50],
          ['Padaria Sol', 1, null],
        ])
        const counts = await summarizeContractorDeliveries(database.db, {
          ...world.input,
          now: NOW,
        })
        expect(byCity.rows.reduce((sum, row) => sum + row.delivered, 0)).toBe(counts.delivered)
        expect(JSON.stringify([byCity, byRecipient])).not.toContain('Vizinha')
        // Documento de cliente nunca sai: só o nome.
        expect(JSON.stringify([byCity, byRecipient])).not.toContain('11111111000191')
      })
    },
  )

  testWithPostgres(
    'mais de 50 grupos: 50 linhas por volume e "Outros" somando o resto até o total do resumo',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seed(database, FILLER_SEEDS)

        const byCity = await summarizeOnTimeByCity(database.db, world.input)
        const byRecipient = await summarizeOnTimeByRecipient(database.db, world.input)
        const hours = await summarizeDeliveryHoursByCity(database.db, world.input)

        const counts = await summarizeContractorDeliveries(database.db, {
          ...world.input,
          now: NOW,
        })
        expect(counts.delivered).toBe(53)
        for (const list of [byCity, byRecipient]) {
          expect(list.rows).toHaveLength(50)
          expect(list.others).toMatchObject({ delivered: 3, label: null })
          expect(
            list.rows.reduce((sum, row) => sum + row.delivered, 0) + (list.others?.delivered ?? 0),
          ).toBe(counts.delivered)
        }
        expect(hours.rows).toHaveLength(50)
        expect(hours.others?.delivered).toBe(3)
        expect(hours.others?.issuedToDeliveredSamples).toBe(3)
      })
    },
  )

  testWithPostgres(
    'devoluções por cliente e por motivo: motivo sem acento, caixa e espaço extra, valor em numeric',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seed(database, MAIN_SEEDS)

        const byRecipient = await summarizeReturnsByRecipient(database.db, world.input)
        const byReason = await summarizeReturnsByReason(database.db, world.input)

        expect(byRecipient.rows.map((row) => [row.label, row.count, row.value])).toEqual([
          ['Loja Lua', 4, '105.20'],
          ['Padaria Sol', 1, '200.10'],
        ])
        expect(byReason.others).toBeNull()
        expect(
          byReason.rows.map((row) => [
            row.reason === null ? null : normalizeReturnReasonKey(row.reason),
            row.count,
            row.value,
          ]),
        ).toEqual([
          ['endereco nao localizado', 2, '50.20'],
          ['recusa do cliente', 2, '250.10'],
          [null, 1, '5.00'],
        ])
        const counts = await summarizeContractorDeliveries(database.db, {
          ...world.input,
          now: NOW,
        })
        expect(byReason.rows.reduce((sum, row) => sum + row.count, 0)).toBe(counts.returned)
        for (const row of [...byRecipient.rows, ...byReason.rows])
          expect(row.value).toMatch(DECIMAL_PATTERN)
      })
    },
  )

  testWithPostgres(
    'valor por semana e por mês contra o período anterior de mesmo tamanho',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seed(database, MAIN_SEEDS)

        const byMonth = await summarizeDeliveredValueByMonth(database.db, world.input)
        const byWeek = await summarizeDeliveredValueByWeek(database.db, world.input)

        expect(byMonth).toEqual({
          previousTotal: '400.00',
          rows: [{ bucket: '2026-11', previousValue: '400.00', value: '1800.75' }],
          total: '1800.75',
          variationPercent: 350.2,
        })
        expect(byWeek.rows).toEqual([
          { bucket: '2026-11-09', previousValue: '400.00', value: '1300.50' },
          { bucket: '2026-11-16', previousValue: '0.00', value: '500.25' },
        ])
        expect(byWeek.total).toBe('1800.75')
        expect(JSON.stringify([byMonth, byWeek])).not.toContain('9999')
      })
    },
  )

  testWithPostgres('top 10 por valor entregue e tempo médio por cidade com a amostra', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seed(database, MAIN_SEEDS)

      const top = await listTopRecipients(database.db, world.input)
      const hours = await summarizeDeliveryHoursByCity(database.db, world.input)

      expect(top.map((row) => [row.label, row.delivered, row.value])).toEqual([
        ['Mercado Aurora', 2, '1500.75'],
        ['Padaria Sol', 1, '300.00'],
      ])
      expect(
        hours.rows.map((row) => [
          row.label,
          row.issuedToDeliveredHours,
          row.issuedToDeliveredSamples,
          row.loadedToDeliveredHours,
          row.loadedToDeliveredSamples,
        ]),
      ).toEqual([
        ['Ribeirão Preto/SP', 88, 2, 24, 1],
        ['Campinas/SP', 76, 1, null, 0],
      ])
    })
  })

  testWithPostgres(
    '"pararam de comprar" usa os dias da empresa e todo o histórico, sem o vizinho',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seed(database, MAIN_SEEDS)
        const stopped = (inactiveDays: number) =>
          listStoppedRecipients(database.db, {
            ...world.input,
            inactiveDays,
            now: NOW,
            period: undefined,
          })

        const thirty = await stopped(30)
        const hundred = await stopped(100)

        expect(thirty.total).toBe(1)
        expect(thirty.rows).toEqual([
          {
            daysSinceLastOrder: 92,
            label: 'Casa Velha',
            lastOrderAt: '2026-09-01T06:00:00.000Z',
            orders: 1,
          },
        ])
        expect(hundred).toMatchObject({ inactiveDays: 100, rows: [], total: 0 })
      })
    },
  )

  testWithPostgres(
    '"pararam de comprar" varre só até 365 dias antes do limite de inatividade (T5.2 M1)',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seed(database, MAIN_SEEDS)
        const stoppedAt = (daysAfterNow: number) =>
          listStoppedRecipients(database.db, {
            ...world.input,
            inactiveDays: 30,
            now: new Date(NOW.getTime() + daysAfterNow * 24 * 60 * 60 * 1000),
            period: undefined,
          })

        expect((await stoppedAt(300)).rows.map((row) => row.label)).toContain('Casa Velha')
        expect((await stoppedAt(400)).rows).toEqual([])
      })
    },
  )
})

async function seed(database: TestDatabase, seeds: readonly Seed[]) {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  const contractorId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()
  const tripId = crypto.randomUUID()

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
  await database.db.insert(trips).values({ companyId, id: tripId, status: 'dispatched', vehicleId })
  await database.db.insert(nfeImports).values({
    companyId,
    correlationId: 'correlation-breakdowns',
    id: importId,
    idempotencyKey: 'breakdowns',
    requestFingerprint: 'fingerprint-breakdowns',
    requestedByUserId: userId,
    source: 'upload',
    status: 'completed',
  })

  for (const [index, item] of seeds.entries()) {
    const documentId = crypto.randomUUID()
    const xmlObjectId = crypto.randomUUID()
    const recipientId = crypto.randomUUID()
    const number = `96${String(index).padStart(4, '0')}`
    await database.db.insert(storedObjects).values({
      bucket: 'integration',
      companyId,
      id: xmlObjectId,
      mimeType: 'application/xml',
      objectKey: `nfe/breakdowns-${number}.xml`,
      provider: 's3',
      purpose: 'nfe_document',
      sha256: String(index + 1).padStart(64, '0'),
      sizeBytes: 100n,
      status: 'final',
    })
    await database.db.insert(nfeDocuments).values({
      accessKey: `35${String(index).padStart(4, '0')}${'7'.repeat(38)}`,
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
      productsValue: `${item.value}00`.replace('.0000', '.0000'),
      series: '1',
      source: 'upload',
      status: 'authorized',
      totalValue: `${item.value}00`,
      xmlObjectId,
      xmlSha256: String(index + 1).padStart(64, '0'),
    })
    await database.db.insert(nfeParticipants).values([
      {
        companyId,
        documentId,
        id: crypto.randomUUID(),
        legalName: 'Emitente',
        role: 'emitter',
        taxId: item.emitterTax ?? OWN_TAX_ID,
      },
      {
        companyId,
        documentId,
        id: recipientId,
        legalName: item.recipientName,
        role: 'recipient',
        taxId: item.recipientTax,
      },
    ])
    await database.db
      .insert(nfeAddresses)
      .values({ city: item.city, companyId, participantId: recipientId, state: item.state })
    const stopId = crypto.randomUUID()
    if (item.estimatedArrivalAt !== undefined) {
      await database.db.insert(tripStops).values({
        addressKey: `stop-${number}`,
        companyId,
        estimatedArrivalAt: new Date(item.estimatedArrivalAt),
        id: stopId,
        label: 'Parada',
        sequence: BigInt(index + 1),
        tripId,
      })
    }
    await database.db.insert(tripDocuments).values({
      companyId,
      id: crypto.randomUUID(),
      nfeDocumentId: documentId,
      separationStatus: item.separation,
      tripId,
      ...(item.estimatedArrivalAt === undefined ? {} : { stopId }),
      ...(item.deliveredAt === undefined ? {} : { deliveredAt: new Date(item.deliveredAt) }),
      ...(item.loadedAt === undefined ? {} : { loadedAt: new Date(item.loadedAt) }),
      ...(item.separation === 'returned'
        ? {
            returnReason: item.returnReason ?? 'Recusa',
            returnedAt: new Date('2026-11-26T10:00:00Z'),
          }
        : {}),
    })
  }

  const context = { companyId, membershipId, userId } as unknown as CompanyContext
  const scope = await new DrizzleContractorPortalRepository(database.db).resolveScope({ context })
  const period = resolveContractorDeliveryPeriod({ from: '2026-11-01', to: '2026-11-30' }, NOW)
  if (period === null) throw new Error('period')

  return { input: { companyId, period, scope } }
}

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_354b_${crypto.randomUUID().replaceAll('-', '')}`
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
