/* Copyright (c) 2026 Ada Technology. MIT License. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { describe, expect, test } from 'bun:test'

import { DeliveriesMapSection } from '../../src/modules/deliveries/DeliveriesMapSection.component'

import {
  isLeavingDepot,
  toDeliveryMarker,
} from '../../src/modules/deliveries/shared/deliveryMapMarker.service'
import {
  isLate,
  showsDeliveryPanels,
} from '../../src/modules/deliveries/shared/deliveryList.service'
import { toDepotPoint } from '../../src/modules/shared/portalResponse.validation'
import type { PortalClient } from '../../src/modules/shared/portalClient.service'
import type { Delivery } from '../../src/modules/shared/portal.types'

const NOW = new Date('2026-12-03T12:00:00Z')
const DEPOT = { latitude: -20.5, longitude: -47.4 }
const EVENT = {
  kind: 'en_route',
  latitude: '-21.1',
  longitude: '-47.8',
  occurredAt: NOW.toISOString(),
}
const DESTINATION = { latitude: '-23.5', longitude: '-46.6' }

function delivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    accessKey: `3526${'1'.repeat(40)}`,
    deliveredAt: null,
    destinationCity: 'Franca',
    destinationPoint: DESTINATION,
    destinationState: 'SP',
    estimatedArrivalAt: null,
    issuedAt: '2026-12-03T09:00:00.000Z',
    lastEvent: null,
    loadedAt: null,
    number: '48213',
    recipientName: 'Atacado Dois Irmãos',
    returnReason: null,
    separationStatus: null,
    series: '1',
    totalValue: '',
    tripStatus: null,
    ...overrides,
  }
}

function marker(input: Delivery, depot: typeof DEPOT | null = DEPOT) {
  return toDeliveryMarker({ delivery: input, depot, now: NOW, selectedKey: null })
}

describe('o pino da nota no mapa (spec 354 T6.11)', () => {
  test.each([
    ['recebida', delivery()],
    ['em separação', delivery({ separationStatus: 'separating' })],
    ['separada', delivery({ separationStatus: 'separated' })],
    ['carregando', delivery({ separationStatus: 'loaded' })],
  ])('nota %s, ainda não despachada, fica no barracão', (_name, input) => {
    expect(marker(input)?.point).toEqual(DEPOT)
  })

  test('a caminho com evento do motorista segue o último evento', () => {
    const marked = marker(delivery({ lastEvent: EVENT, tripStatus: 'in_transit' }))

    expect(marked?.point).toEqual({ latitude: -21.1, longitude: -47.8 })
  })

  test('a caminho sem nenhum evento sai do barracão, nunca do destinatário', () => {
    const input = delivery({ tripStatus: 'dispatched' })

    expect(marker(input)?.point).toEqual(DEPOT)
    expect(isLeavingDepot(input)).toBe(true)
    expect(isLeavingDepot(delivery({ lastEvent: EVENT, tripStatus: 'dispatched' }))).toBe(false)
  })

  test('entregue e devolvida ficam no endereço de entrega', () => {
    const expected = { latitude: -23.5, longitude: -46.6 }

    expect(marker(delivery({ deliveredAt: '2026-12-03T10:00:00Z' }))?.point).toEqual(expected)
    expect(marker(delivery({ separationStatus: 'returned' }))?.point).toEqual(expected)
  })

  test('sem barracão, a nota que dependia dele sai do mapa; a entregue continua', () => {
    expect(marker(delivery(), null)).toBeNull()
    expect(marker(delivery({ tripStatus: 'in_transit' }), null)).toBeNull()
    expect(marker(delivery({ lastEvent: EVENT, tripStatus: 'in_transit' }), null)).not.toBeNull()
    expect(marker(delivery({ deliveredAt: '2026-12-03T10:00:00Z' }), null)).not.toBeNull()
  })

  test('atrasada em separação continua no barracão, com a situação de atraso', () => {
    const late = delivery({
      estimatedArrivalAt: '2026-12-01T10:00:00Z',
      separationStatus: 'separating',
    })

    expect(isLate(late, NOW)).toBe(true)
    expect(marker(late)).toMatchObject({ point: DEPOT, status: 'late' })
  })
})

describe('a resposta do barracão', () => {
  test('lê o ponto; ausência ou lixo viram nulo', () => {
    expect(toDepotPoint({ data: { point: { latitude: '-20.5', longitude: '-47.4' } } })).toEqual({
      latitude: '-20.5',
      longitude: '-47.4',
    })
    expect(toDepotPoint({ data: { point: null } })).toBeNull()
    expect(toDepotPoint({ data: { point: { latitude: 'x', longitude: '1' } } })).toBeNull()
    expect(toDepotPoint(null)).toBeNull()
  })
})

describe('"Atrasadas" com zero e com várias notas (spec 354 T6.11)', () => {
  const late = (accessKey: string) =>
    delivery({
      accessKey,
      estimatedArrivalAt: '2026-12-01T10:00:00Z',
      separationStatus: 'separating',
    })

  function renderSection(deliveries: readonly Delivery[]): string {
    const client = {
      readDeliveryRoutes: () => Promise.resolve([]),
      readDepotPoint: () => Promise.resolve({ latitude: '-20.5', longitude: '-47.4' }),
    } as unknown as PortalClient

    return renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(DeliveriesMapSection, {
          client,
          deliveries,
          filterLabel: 'Atrasadas',
          now: NOW,
          onSelect: () => undefined,
          selectedKey: null,
        }),
      ),
    )
  }

  test('o mapa filtrado não quebra sem notas nem com várias', () => {
    expect(renderSection([])).toContain('0 de 0 notas no mapa')
    expect(renderSection([late('1'.repeat(44)), late('2'.repeat(44))])).toContain(
      'Atrasadas no mapa',
    )
  })

  test('filtro sem nota diz isso, e não que falta endereço (spec 354 T6.15)', () => {
    const empty = renderSection([])
    expect(empty).toContain('Nenhuma nota para mostrar no mapa com o filtro')
    expect(empty).not.toContain('ainda não têm endereço localizado')
  })

  test('o painel da lista continua na tela quando o filtro não devolve nota', () => {
    expect(showsDeliveryPanels({ activeFilters: 1, rowCount: 0 })).toBe(true)
    expect(showsDeliveryPanels({ activeFilters: 0, rowCount: 0 })).toBe(false)
    expect(showsDeliveryPanels({ activeFilters: 0, rowCount: 3 })).toBe(true)
  })
})
