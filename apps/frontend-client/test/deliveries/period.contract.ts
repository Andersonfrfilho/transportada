/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  MAX_PERIOD_DAYS,
  periodQueryString,
  toPeriodQuery,
} from '@/modules/shared/deliveryPeriod.service'
import { createPortalClient } from '@/modules/shared/portalClient.service'
import { toDeliveryPage, toDeliverySummary } from '@/modules/shared/portalResponse.validation'
import { toDeliveryView } from '@/modules/deliveries/shared/deliveryStatus.service'

const NOW = new Date('2026-12-02T15:00:00Z')

describe('o período do portal vai para o servidor (spec 353)', () => {
  test('30 dias é o padrão do servidor: nada na query', () => {
    expect(toPeriodQuery({ from: '', preset: '30', to: '' }, NOW)).toEqual({})
  })

  test('os atalhos mandam só o início, em dia de Brasília', () => {
    expect(toPeriodQuery({ from: '', preset: '7', to: '' }, NOW)).toEqual({ from: '2026-11-25' })
    expect(toPeriodQuery({ from: '', preset: '365', to: '' }, NOW)).toEqual({ from: '2025-12-02' })
  })

  test('o personalizado exige os dois dias, na ordem e dentro do teto', () => {
    const custom = (from: string, to: string) => toPeriodQuery({ from, preset: 'custom', to }, NOW)

    expect(custom('2026-11-01', '2026-11-30')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(custom('', '2026-11-30')).toBeNull()
    expect(custom('2026-11-30', '2026-11-01')).toBeNull()
    expect(MAX_PERIOD_DAYS).toBe(366)
    expect(custom('2025-11-30', '2026-11-30')).not.toBeNull()
    expect(custom('2025-11-29', '2026-11-30')).toBeNull()
  })

  test('a query só leva from e to', () => {
    expect(periodQueryString({})).toBe('')
    expect(periodQueryString({ from: '2026-11-01', to: '2026-11-30' })).toBe(
      'from=2026-11-01&to=2026-11-30',
    )
  })
})

describe('a página e o resumo do servidor (spec 353)', () => {
  test('servidor antigo, sem pagination, é página única', () => {
    expect(toDeliveryPage({ data: [] })).toEqual({ deliveries: [], nextCursor: null })
    expect(toDeliveryPage({ data: [], pagination: { nextCursor: 'abc' } }).nextCursor).toBe('abc')
  })

  test('o resumo lê só contagens, e o que falta vira zero', () => {
    expect(toDeliverySummary({ data: { inTransit: 2, late: 'x', total: 5420 } })).toEqual({
      delivered: 0,
      inTransit: 2,
      late: 0,
      openOccurrences: 0,
      returned: 0,
      occurrencesByType: [],
      times: null,
      total: 5420,
      waiting: 0,
    })
  })

  test('o cliente pede período e cursor na query, e o resumo na rota própria', async () => {
    const paths: string[] = []
    const client = createPortalClient({
      apiUrl: 'https://api.test',
      fetch: (input) => {
        paths.push(typeof input === 'string' ? input : '')
        return Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      },
      getAccessToken: () => Promise.resolve('token'),
    })

    await client.listDeliveryPage({ cursor: null, period: {} })
    await client.listDeliveryPage({ cursor: 'a b', period: { from: '2026-11-01' } })
    await client.readDeliverySummary({ from: '2026-11-01', to: '2026-11-30' })

    expect(paths).toEqual([
      'https://api.test/client/me/deliveries',
      'https://api.test/client/me/deliveries?from=2026-11-01&cursor=a%20b',
      'https://api.test/client/me/delivery-summary?from=2026-11-01&to=2026-11-30',
    ])
  })
})

/**
 * Paridade com o SQL do servidor (`contractor-delivery-stage.support.ts`): estes são os mesmos
 * casos que o teste de integração da API semeia — a ordem devolvida, entregue, a caminho, separação.
 */
describe('a situação do portal tem a mesma regra do SQL do resumo', () => {
  const base = {
    accessKey: 'k',
    deliveredAt: null,
    destinationCity: null,
    destinationPoint: null,
    lastEvent: null,
    loadedAt: null,
    totalValue: '',
    destinationState: null,
    estimatedArrivalAt: null,
    issuedAt: '2026-12-01T00:00:00Z',
    number: '1',
    recipientName: null,
    returnReason: null,
    separationStatus: null,
    series: '1',
    tripStatus: null,
  }

  test.each([
    [{ separationStatus: 'returned', tripStatus: 'dispatched' }, 'returned'],
    [{ deliveredAt: '2026-11-20T00:00:00Z', separationStatus: 'delivered' }, 'delivered'],
    [{ separationStatus: 'delivered' }, 'delivered'],
    [{ separationStatus: 'loaded', tripStatus: 'dispatched' }, 'transit'],
    [{ separationStatus: 'loaded', tripStatus: 'draft' }, 'separating'],
    [{ separationStatus: 'pending' }, 'separating'],
    [{}, 'received'],
  ] as const)('%j é %s', (override, stage) => {
    expect(toDeliveryView({ ...base, ...override }).stage).toBe(stage)
  })
})
