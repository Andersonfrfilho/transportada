/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T3.2 — os clientes atendidos contra Postgres: dias desde o último pedido, inativo pelo N da empresa,
 * entregas e valor só do período, pino da última parada entregue, busca, ordenação, paginação com total e o vizinho
 * nunca visível.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import { resolveContractorDeliveryPeriod } from '../../src/contractor-portal/domain/contractor-delivery-period.policy.js'
import type { ListContractorServedRecipientsFilter } from '../../src/contractor-portal/application/contractor-recommendation.types.js'
import {
  NEIGHBOR_TAX_ID,
  openSharedWorldDatabase,
  seedPortalWorld,
  type PortalWorld,
  type SharedWorldDatabase,
  type WorldNote,
} from '../fixtures/contractor-portal-world.fixture.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

const NOW = new Date('2026-12-02T12:00:00.000Z')
const RESOLVED_PERIOD = resolveContractorDeliveryPeriod(
  { from: '2026-11-01', to: '2026-11-30' },
  NOW,
)
if (RESOLVED_PERIOD === null) throw new Error('period')
const PERIOD = RESOLVED_PERIOD

const AURORA = { recipientName: 'Mercado Aurora', recipientTax: '11111111000191' }
const SOL = { recipientName: 'Padaria Sol', recipientTax: '22222222000192' }
const VELHA = { recipientName: 'Casa Velha', recipientTax: '44444444000194' }

const NOTES: readonly WorldNote[] = [
  {
    ...AURORA,
    addressKey: 'aurora-1',
    city: 'Ribeirão Preto',
    deliveredAt: '2026-11-10T10:00:00Z',
    issuedAt: '2026-11-05T06:00:00Z',
    value: '1000.50',
  },
  {
    ...AURORA,
    addressKey: 'aurora-2',
    city: 'Ribeirão Preto',
    deliveredAt: '2026-11-25T10:00:00Z',
    issuedAt: '2026-11-20T06:00:00Z',
    value: '500.25',
  },
  // Entregue depois do fim do período: conta no último pedido e na última entrega, não nas entregas do período.
  {
    ...AURORA,
    addressKey: 'aurora-3',
    city: 'Ribeirão Preto',
    deliveredAt: '2026-12-01T10:00:00Z',
    issuedAt: '2026-11-29T06:00:00Z',
    value: '7.00',
  },
  // Antes do período: não conta como entrega do período, mas conta no último pedido.
  {
    ...AURORA,
    addressKey: 'aurora-0',
    city: 'Ribeirão Preto',
    deliveredAt: '2026-10-10T10:00:00Z',
    issuedAt: '2026-10-05T06:00:00Z',
    value: '400.00',
  },
  {
    ...SOL,
    city: 'Campinas',
    deliveredAt: '2026-11-15T10:00:00Z',
    issuedAt: '2026-11-12T06:00:00Z',
    value: '300.00',
  },
  {
    ...VELHA,
    city: 'Sorocaba',
    deliveredAt: '2026-09-05T10:00:00Z',
    issuedAt: '2026-09-01T06:00:00Z',
    value: '70.00',
  },
  {
    city: 'Cidade do Vizinho',
    deliveredAt: '2026-11-12T10:00:00Z',
    emitterTax: NEIGHBOR_TAX_ID,
    issuedAt: '2026-11-11T06:00:00Z',
    recipientName: 'Cliente do Vizinho',
    recipientTax: '99999999000199',
    state: 'RJ',
    value: '9999.00',
  },
]

const FILTER: ListContractorServedRecipientsFilter = {
  direction: 'asc',
  onlyInactive: false,
  page: 1,
  perPage: 20,
  search: undefined,
  sort: 'lastOrderAt',
}

let shared: SharedWorldDatabase | undefined
let world: PortalWorld | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  shared = await openSharedWorldDatabase(databaseUrl, 'transportada_354c')
  world = await seedPortalWorld(shared.database, NOTES, {
    geocoded: {
      'aurora-1': ['-21.1000000', '-47.8000000'],
      'aurora-2': ['-21.2000000', '-47.9000000'],
      'aurora-3': ['-21.3000000', '-48.0000000'],
    },
  })
}, 60_000)

afterAll(async () => {
  await shared?.close()
})

function list(filter: Partial<ListContractorServedRecipientsFilter>, inactiveDays = 30) {
  if (shared === undefined || world === undefined) throw new Error('database')
  return world.repository.listServedRecipients({
    context: world.context,
    filter: { ...FILTER, ...filter },
    inactiveDays,
    now: NOW,
    period: PERIOD,
    scope: world.scope,
  })
}

describe('clientes atendidos contra Postgres (spec 354 T3.2)', () => {
  testWithPostgres(
    'lista só os clientes do recorte, do mais frio ao mais recente, com o total',
    async () => {
      const result = await list({})

      expect(result.total).toBe(3)
      expect(result.rows.map((row) => row.label)).toEqual([
        'Casa Velha',
        'Padaria Sol',
        'Mercado Aurora',
      ])
      expect(JSON.stringify(result)).not.toContain('Vizinho')
      expect(JSON.stringify(result)).not.toContain('9999')
    },
  )

  testWithPostgres('dias desde o último pedido e inativo pelo N da empresa', async () => {
    const thirty = await list({})
    const hundred = await list({}, 100)

    expect(thirty.rows.map((row) => [row.label, row.daysSinceLastOrder, row.isInactive])).toEqual([
      ['Casa Velha', 92, true],
      ['Padaria Sol', 20, false],
      ['Mercado Aurora', 3, false],
    ])
    expect(hundred.rows.every((row) => !row.isInactive)).toBe(true)
    expect((await list({ onlyInactive: true })).rows.map((row) => row.label)).toEqual([
      'Casa Velha',
    ])
    expect((await list({ onlyInactive: true })).total).toBe(1)
  })

  testWithPostgres(
    'entregas e valor são só do período; o último pedido e a última entrega, de todo o histórico',
    async () => {
      const aurora = (await list({})).rows.find((row) => row.label === 'Mercado Aurora')

      expect(aurora).toMatchObject({
        city: 'Ribeirão Preto/SP',
        delivered: 2,
        deliveredValue: '1500.75',
        lastDeliveredAt: '2026-12-01T10:00:00.000Z',
        lastOrderAt: '2026-11-29T06:00:00.000Z',
      })
      const velha = (await list({})).rows.find((row) => row.label === 'Casa Velha')
      expect(velha).toMatchObject({ delivered: 0, deliveredValue: '0.00' })
      expect(velha?.lastDeliveredAt).toBe('2026-09-05T10:00:00.000Z')
    },
  )

  testWithPostgres('o pino é o da última parada entregue; sem coordenada, sem pino', async () => {
    const rows = (await list({})).rows

    expect(rows.find((row) => row.label === 'Mercado Aurora')?.pin).toEqual({
      latitude: -21.3,
      longitude: -48,
    })
    expect(rows.find((row) => row.label === 'Padaria Sol')?.pin).toBeNull()
  })

  testWithPostgres(
    'busca por nome, cidade e dígitos do documento; ordenação e página no servidor',
    async () => {
      expect((await list({ search: 'aurora' })).rows.map((row) => row.label)).toEqual([
        'Mercado Aurora',
      ])
      expect((await list({ search: 'campinas' })).rows.map((row) => row.label)).toEqual([
        'Padaria Sol',
      ])
      expect((await list({ search: '44.444.444' })).rows.map((row) => row.label)).toEqual([
        'Casa Velha',
      ])
      expect((await list({ search: 'vizinho' })).total).toBe(0)
      expect((await list({ search: '99999999' })).total).toBe(0)
      expect((await list({ search: '%' })).total).toBe(0)

      const byValue = await list({ direction: 'desc', sort: 'deliveredValue' })
      expect(byValue.rows.map((row) => row.label)).toEqual([
        'Mercado Aurora',
        'Padaria Sol',
        'Casa Velha',
      ])
      const secondPage = await list({ page: 2, perPage: 2 })
      expect(secondPage.rows.map((row) => row.label)).toEqual(['Mercado Aurora'])
      expect(secondPage.total).toBe(3)
    },
  )
})
