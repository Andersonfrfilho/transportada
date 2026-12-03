/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  buildDeliveryTimeline,
  crewHeading,
} from '../../src/modules/deliveries/shared/deliveryTimeline.service'
import {
  MAP_STATUS_ORDER,
  mapMarkerLabel,
  toMapStatus,
} from '../../src/modules/deliveries/shared/mapStatus.service'
import { toDeliveryEvents } from '../../src/modules/shared/portalResponse.validation'
import type { Delivery, DeliveryEvents } from '../../src/modules/shared/portal.types'

const NOW = new Date('2026-12-03T12:00:00Z')

function delivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    accessKey: `3526${'1'.repeat(40)}`,
    deliveredAt: null,
    destinationCity: 'Franca',
    destinationPoint: null,
    destinationState: 'SP',
    estimatedArrivalAt: null,
    issuedAt: '2026-12-01T09:00:00.000Z',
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

describe('a equipe no histórico da entrega', () => {
  test('lê motorista e placa de data.crew', () => {
    const events = toDeliveryEvents({
      data: { crew: { driverName: ' João da Silva ', vehiclePlate: 'ABC1D23' }, events: [] },
    })
    expect(events.crew).toEqual({ driverName: 'João da Silva', vehiclePlate: 'ABC1D23' })
  })

  test('crew nulo, ausente ou vazio vira null (servidor antigo ou viagem sem motorista)', () => {
    expect(toDeliveryEvents({ data: { crew: null, events: [] } }).crew).toBeNull()
    expect(toDeliveryEvents({ data: { events: [] } }).crew).toBeNull()
    expect(
      toDeliveryEvents({ data: { crew: { driverName: null, vehiclePlate: '  ' }, events: [] } })
        .crew,
    ).toBeNull()
  })

  test('aceita só a placa ou só o motorista', () => {
    const plateOnly = toDeliveryEvents({
      data: { crew: { driverName: null, vehiclePlate: 'ABC1D23' }, events: [] },
    })
    expect(plateOnly.crew).toEqual({ driverName: null, vehiclePlate: 'ABC1D23' })
  })

  test('o título muda com a entrega', () => {
    expect(crewHeading(true)).toBe('Entregue por')
    expect(crewHeading(false)).toBe('Em rota com')
  })
})

describe('a linha do tempo e o diagrama de tempo', () => {
  const events: DeliveryEvents = {
    crew: null,
    destination: null,
    events: [
      { kind: 'delivered', occurredAt: '2026-12-03T10:00:00Z' },
      { kind: 'received', occurredAt: '2026-12-01T10:00:00Z' },
      { kind: 'loaded', occurredAt: '2026-12-02T20:00:00Z' },
      { kind: 'separated', occurredAt: '2026-12-02T10:00:00Z' },
      { kind: 'arrived', occurredAt: '2026-12-03T09:00:00Z' },
    ],
  }

  test('ordena os marcos e mede o tempo entre consecutivos', () => {
    const timeline = buildDeliveryTimeline(events)
    expect(timeline.milestones.map((milestone) => milestone.kind)).toEqual([
      'received',
      'separated',
      'loaded',
      'arrived',
      'delivered',
    ])
    expect(timeline.milestones.map((milestone) => milestone.elapsedHours)).toEqual([
      null,
      24,
      10,
      13,
      1,
    ])
    expect(timeline.milestones.at(-1)?.state).toBe('done')
    expect(timeline.totalHours).toBe(48)
  })

  test('as quatro faixas somam o tempo total', () => {
    const { segments, totalHours } = buildDeliveryTimeline(events)
    expect(segments.map((segment) => segment.label)).toEqual([
      'Recebida → Separada',
      'Separada → Embarcada',
      'Embarcada → Chegou',
      'Chegou → Entregue',
    ])
    expect(segments.reduce((sum, segment) => sum + segment.hours, 0)).toBe(totalHours)
  })

  test('nota em andamento: o último marco é o atual e faltam faixas', () => {
    const timeline = buildDeliveryTimeline({
      crew: null,
      destination: null,
      events: events.events.slice(1, 4),
    })
    expect(timeline.milestones.at(-1)?.state).toBe('current')
    expect(timeline.segments.map((segment) => segment.key)).toEqual([
      'receivedToSeparated',
      'separatedToLoaded',
    ])
  })
})

describe('a situação do alfinete no mapa', () => {
  test('cada situação tem o seu status', () => {
    expect(toMapStatus(delivery(), NOW)).toBe('received')
    expect(toMapStatus(delivery({ separationStatus: 'pending' }), NOW)).toBe('received')
    expect(toMapStatus(delivery({ separationStatus: 'separated' }), NOW)).toBe('separated')
    expect(toMapStatus(delivery({ separationStatus: 'loaded', tripStatus: 'draft' }), NOW)).toBe(
      'loading',
    )
    expect(toMapStatus(delivery({ tripStatus: 'in_transit' }), NOW)).toBe('transit')
    expect(toMapStatus(delivery({ deliveredAt: '2026-12-02T10:00:00Z' }), NOW)).toBe('delivered')
    expect(toMapStatus(delivery({ separationStatus: 'returned' }), NOW)).toBe('returned')
  })

  test('atrasada vale para nota em aberto com a previsão vencida, nunca para entregue', () => {
    const past = '2026-12-02T10:00:00Z'
    expect(toMapStatus(delivery({ estimatedArrivalAt: past, tripStatus: 'in_transit' }), NOW)).toBe(
      'late',
    )
    expect(toMapStatus(delivery({ deliveredAt: past, estimatedArrivalAt: past }), NOW)).toBe(
      'delivered',
    )
  })

  test('o título diz nota, situação e cliente', () => {
    expect(mapMarkerLabel(delivery(), 'transit')).toBe(
      'NF 48213 · Despachada / a caminho · Atacado Dois Irmãos',
    )
    expect(mapMarkerLabel(delivery({ recipientName: null }), 'late')).toBe('NF 48213 · Atrasada')
    expect(MAP_STATUS_ORDER).toHaveLength(7)
  })
})
