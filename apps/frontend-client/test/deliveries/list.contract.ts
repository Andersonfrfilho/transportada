/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  completedShare,
  countDeliveries,
  deliveryProgress,
  exportProgressText,
  fetchAllDeliveries,
  destinationLabel,
  isLate,
  matchesSearch,
  overallProgress,
  sortDeliveries,
  toDeliveryCounters,
} from '../../src/modules/deliveries/shared/deliveryList.service'
import type { Delivery } from '../../src/modules/shared/portal.types'

const NOW = new Date('2026-12-01T12:00:00Z')

function delivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    accessKey: `3526${'1'.repeat(40)}`,
    deliveredAt: null,
    destinationCity: 'Franca',
    destinationPoint: null,
    lastEvent: null,
    loadedAt: null,
    totalValue: '',
    destinationState: 'SP',
    estimatedArrivalAt: null,
    issuedAt: '2026-11-30T09:00:00.000Z',
    number: '48213',
    recipientName: 'Atacado Dois Irmãos',
    returnReason: null,
    separationStatus: null,
    series: '1',
    tripStatus: null,
    ...overrides,
  }
}

describe('o andamento da nota (spec 348 D14)', () => {
  test('cada situação tem o seu percentual', () => {
    expect(deliveryProgress(delivery())).toBe(10)
    expect(deliveryProgress(delivery({ separationStatus: 'separating' }))).toBe(30)
    expect(deliveryProgress(delivery({ separationStatus: 'loaded' }))).toBe(50)
    expect(deliveryProgress(delivery({ tripStatus: 'in_transit' }))).toBe(50)
    expect(deliveryProgress(delivery({ deliveredAt: '2026-12-01T10:00:00Z' }))).toBe(100)
    expect(deliveryProgress(delivery({ separationStatus: 'returned' }))).toBe(100)
  })

  test('a caminho cresce de 50 a 95 com a distância percorrida, e nunca passa disso', () => {
    const transit = delivery({ tripStatus: 'dispatched' })
    expect(deliveryProgress(transit, 0)).toBe(50)
    expect(deliveryProgress(transit, 0.5)).toBe(73)
    expect(deliveryProgress(transit, 1)).toBe(95)
    expect(deliveryProgress(transit, 3)).toBe(95)
  })

  test('o total é a média das notas; sem notas é zero', () => {
    expect(overallProgress([])).toBe(0)
    expect(overallProgress([delivery(), delivery({ deliveredAt: '2026-12-01T10:00:00Z' })])).toBe(
      55,
    )
  })
})

describe('atrasada (spec 348 D15)', () => {
  test('previsão vencida e ainda não entregue', () => {
    expect(isLate(delivery({ estimatedArrivalAt: '2026-12-01T08:00:00Z' }), NOW)).toBe(true)
    expect(isLate(delivery({ estimatedArrivalAt: '2026-12-02T08:00:00Z' }), NOW)).toBe(false)
    expect(isLate(delivery(), NOW)).toBe(false)
    expect(
      isLate(
        delivery({
          deliveredAt: '2026-12-01T09:00:00Z',
          estimatedArrivalAt: '2026-12-01T08:00:00Z',
        }),
        NOW,
      ),
    ).toBe(false)
  })

  test('as atrasadas vêm primeiro, depois a previsão mais próxima', () => {
    const sorted = sortDeliveries(
      [
        delivery({ estimatedArrivalAt: '2026-12-03T08:00:00Z', number: 'B' }),
        delivery({ number: 'C' }),
        delivery({ estimatedArrivalAt: '2026-12-01T08:00:00Z', number: 'A' }),
        delivery({ estimatedArrivalAt: '2026-12-02T08:00:00Z', number: 'D' }),
      ],
      NOW,
    )
    expect(sorted.map((item) => item.number)).toEqual(['A', 'D', 'B', 'C'])
  })
})

describe('filtros e contadores (spec 348 D13)', () => {
  test('a busca acha por nota, destinatário e cidade, sem acento nem caixa', () => {
    expect(matchesSearch(delivery(), '48213')).toBe(true)
    expect(matchesSearch(delivery(), 'irmaos')).toBe(true)
    expect(matchesSearch(delivery(), 'FRANCA/sp')).toBe(true)
    expect(matchesSearch(delivery(), 'ribeirão')).toBe(false)
  })

  test('o destino sai como cidade/UF, e vazio sem dado', () => {
    expect(destinationLabel(delivery())).toBe('Franca/SP')
    expect(destinationLabel(delivery({ destinationCity: null, destinationState: null }))).toBe('')
  })

  test('os contadores separam as situações; atrasada atravessa as etapas', () => {
    const counters = countDeliveries(
      [
        delivery(),
        delivery({ tripStatus: 'in_transit', estimatedArrivalAt: '2026-12-01T08:00:00Z' }),
        delivery({ deliveredAt: '2026-12-01T09:00:00Z' }),
        delivery({ separationStatus: 'returned' }),
      ],
      NOW,
    )
    expect(counters).toEqual({ delivered: 1, late: 1, returned: 1, separating: 1, transit: 1 })
  })
})

describe('contadores da lista vêm do servidor', () => {
  const counts = {
    delivered: 1344,
    inTransit: 6,
    late: 2,
    openOccurrences: 0,
    returned: 10,
    occurrencesByType: [],
    times: null,
    total: 1676,
    waiting: 94,
  }

  test('a contagem do período inteiro vence a das páginas carregadas', () => {
    expect(toDeliveryCounters(counts)).toEqual({
      delivered: 1344,
      late: 2,
      returned: 10,
      separating: 94,
      transit: 6,
    })
  })

  test('concluídas = entregues + devolvidas sobre o total, e zero sem nota', () => {
    expect(completedShare(counts)).toBe(81)
    expect(completedShare({ ...counts, delivered: 0, returned: 0, total: 0 })).toBe(0)
  })
})

describe('fetchAllDeliveries (planilha com todas as notas)', () => {
  test('percorre todas as páginas, repassa os filtros e não repete nota', async () => {
    const calls: Array<{ cursor: string | null; search?: string; status?: string }> = []
    const pages = [
      {
        deliveries: [delivery({ accessKey: 'a' }), delivery({ accessKey: 'b' })],
        nextCursor: 'c1',
      },
      {
        deliveries: [delivery({ accessKey: 'b' }), delivery({ accessKey: 'c' })],
        nextCursor: 'c2',
      },
      { deliveries: [delivery({ accessKey: 'd' })], nextCursor: null },
    ]
    const result = await fetchAllDeliveries(
      (input) => {
        calls.push({
          cursor: input.cursor,
          ...(input.search === undefined ? {} : { search: input.search }),
          ...(input.status === undefined ? {} : { status: input.status }),
        })
        return Promise.resolve(pages[calls.length - 1]!)
      },
      { from: '2026-09-08', to: '2026-12-07' },
      { search: 'x', status: 'delivered' },
    )
    expect(result.map((item) => item.accessKey)).toEqual(['a', 'b', 'c', 'd'])
    expect(calls.map((call) => call.cursor)).toEqual([null, 'c1', 'c2'])
    expect(calls.every((call) => call.status === 'delivered' && call.search === 'x')).toBe(true)
  })

  test('cursor que repete encerra em vez de girar para sempre', async () => {
    const result = await fetchAllDeliveries(
      () => Promise.resolve({ deliveries: [delivery()], nextCursor: 'same' }),
      {},
      {},
    )
    expect(result.length).toBe(1)
  })
})

describe('progresso da exportação', () => {
  test('informa quantas notas já foram buscadas a cada página', async () => {
    const seen: number[] = []
    const pages = [
      {
        deliveries: [delivery({ accessKey: 'a' }), delivery({ accessKey: 'b' })],
        nextCursor: 'c1',
      },
      { deliveries: [delivery({ accessKey: 'c' })], nextCursor: null },
    ]
    let call = 0
    await fetchAllDeliveries(
      () => Promise.resolve(pages[call++]!),
      {},
      {},
      (loaded) => seen.push(loaded),
    )
    expect(seen).toEqual([2, 3])
  })

  test('texto com e sem total conhecido', () => {
    expect(exportProgressText(400, 1653)).toBe('Exportando 400 de 1653 notas…')
    expect(exportProgressText(400, null)).toBe('Exportando 400 notas…')
  })
})
