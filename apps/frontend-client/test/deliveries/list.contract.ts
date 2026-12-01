/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  countDeliveries,
  deliveryProgress,
  destinationLabel,
  filterByIssuedPeriod,
  isLate,
  matchesSearch,
  overallProgress,
  sortDeliveries,
} from '../../src/modules/deliveries/shared/deliveryList.service'
import type { Delivery } from '../../src/modules/shared/portal.types'

const NOW = new Date('2026-12-01T12:00:00Z')

function delivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    accessKey: `3526${'1'.repeat(40)}`,
    deliveredAt: null,
    destinationCity: 'Franca',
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

  test('o período corta pela emissão', () => {
    const old = delivery({ issuedAt: '2026-10-01T00:00:00Z' })
    expect(filterByIssuedPeriod([delivery(), old], '7', NOW)).toHaveLength(1)
    expect(filterByIssuedPeriod([delivery(), old], 'all', NOW)).toHaveLength(2)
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
