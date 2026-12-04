/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import { toDeliveryRoutes } from '../../src/modules/deliveries/shared/deliveryRoutes.validation'
import type { MapMarker } from '../../src/modules/deliveries/shared/mapBounds.service'
import {
  groupMarkers,
  isMarkerGroupId,
} from '../../src/modules/deliveries/shared/mapMarkerGroups.service'
import { buildMapRouteLayer } from '../../src/modules/deliveries/shared/mapRoutes.service'
import type { DeliveryRoute } from '../../src/modules/shared/portal.types'

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const key = (digit: string): string => `35${digit.repeat(42)}`

function note(digit: string, status: MapMarker['status'] = 'transit'): MapMarker {
  return {
    destination: null,
    id: key(digit),
    label: `NF ${digit}`,
    point: { latitude: -21.2, longitude: -47.8 },
    status,
  }
}

const ROUTE: DeliveryRoute = {
  stops: [
    {
      accessKeys: [key('1')],
      isNext: false,
      latitude: '-21.1000000',
      longitude: '-47.1000000',
      order: 1,
      state: 'delivered',
    },
    {
      accessKeys: [key('2'), key('3')],
      isNext: true,
      latitude: '-21.5000000',
      longitude: '-47.5000000',
      order: 2,
      state: 'open',
    },
    {
      accessKeys: [key('4')],
      isNext: false,
      latitude: '-21.9000000',
      longitude: '-47.9000000',
      order: 3,
      state: 'open',
    },
  ],
  vehicleCategory: 'van',
}

const NOTES = new Map(['1', '2', '3', '4'].map((digit) => [key(digit), note(digit)] as const))

describe('a rota numerada no mapa (spec 354 RF-B4)', () => {
  test('o pino leva a ordem relativa que a API mandou, e entregue mantém número e cor de entregue', () => {
    const layer = buildMapRouteLayer({ markersByKey: NOTES, routes: [ROUTE] })

    expect(layer.markers.map((marker) => marker.routeOrder)).toEqual([1, 2, 3])
    expect(layer.markers[0]).toMatchObject({ id: key('1'), routeOrder: 1, status: 'delivered' })
    expect(layer.markers.map((marker) => marker.status)).toEqual([
      'delivered',
      'transit',
      'transit',
    ])
  })

  test('a próxima parada é destacada e carrega o veículo da viagem', () => {
    const layer = buildMapRouteLayer({ markersByKey: NOTES, routes: [ROUTE] })

    expect(layer.markers.map((marker) => marker.isNextStop)).toEqual([false, true, false])
    expect(layer.markers.every((marker) => marker.vehicleCategory === 'van')).toBe(true)
  })

  test('parada com várias notas é um pino com a lista; com uma nota só, o pino abre a nota', () => {
    const [first, second] = buildMapRouteLayer({ markersByKey: NOTES, routes: [ROUTE] }).markers

    expect(first?.id).toBe(key('1'))
    expect(isMarkerGroupId(second?.id ?? '')).toBe(true)
    expect(second?.members?.map((member) => member.id)).toEqual([key('2'), key('3')])
  })

  test('a linha é reta entre as paradas dele, na ordem, sem nenhum ponto a mais', () => {
    const { lines } = buildMapRouteLayer({ markersByKey: NOTES, routes: [ROUTE] })

    expect(lines).toEqual([
      [
        { latitude: -21.1, longitude: -47.1 },
        { latitude: -21.5, longitude: -47.5 },
        { latitude: -21.9, longitude: -47.9 },
      ],
    ])
  })

  test('escopo negativo: nota de outro contratante, mesmo no mapa, não vira parada nem muda a numeração', () => {
    const neighbor = note('9')
    const withNeighbor = new Map([...NOTES, [neighbor.id, neighbor] as const])

    const base = buildMapRouteLayer({ markersByKey: NOTES, routes: [ROUTE] })
    const polluted = buildMapRouteLayer({ markersByKey: withNeighbor, routes: [ROUTE] })

    expect(polluted).toEqual(base)
    expect(polluted.coveredKeys.has(neighbor.id)).toBe(false)
    expect(polluted.markers.some((marker) => marker.id === neighbor.id)).toBe(false)
  })

  test('as notas que viram parada não são desenhadas duas vezes', () => {
    const layer = buildMapRouteLayer({ markersByKey: NOTES, routes: [ROUTE] })

    expect([...layer.coveredKeys].sort()).toEqual([key('1'), key('2'), key('3'), key('4')])
  })

  test('parada numerada nunca é agrupada com outro pino na mesma coordenada', () => {
    const stop = buildMapRouteLayer({ markersByKey: NOTES, routes: [ROUTE] })
      .markers[0] as MapMarker
    const sameSpot: MapMarker = { ...note('7'), point: stop.point }

    const grouped = groupMarkers({
      markers: [stop, sameSpot, { ...sameSpot, id: 'x' }],
      selectedId: null,
    })

    expect(grouped.find((marker) => marker.routeOrder === 1)).toBe(stop)
  })

  test('rota com uma parada só não desenha linha, e coordenada ilegível não entra', () => {
    const [stop] = ROUTE.stops
    const single: DeliveryRoute = { ...ROUTE, stops: stop === undefined ? [] : [stop] }
    const broken: DeliveryRoute = {
      ...ROUTE,
      stops: ROUTE.stops.map((item) => ({ ...item, latitude: '999' })),
    }

    expect(buildMapRouteLayer({ markersByKey: NOTES, routes: [single] }).lines).toEqual([])
    expect(buildMapRouteLayer({ markersByKey: NOTES, routes: [broken] }).markers).toEqual([])
  })
})

describe('a resposta da rota atravessa a fronteira só com o que o portal desenha (spec 354 RF-B4)', () => {
  const payload = {
    data: [
      {
        plate: 'ABC1D23',
        stops: [
          {
            accessKeys: [key('1')],
            isNext: true,
            latitude: '-21.1',
            longitude: '-47.1',
            order: 2,
            sequence: 17,
            state: 'open',
            stopId: 'segredo',
          },
          {
            accessKeys: [key('2')],
            isNext: false,
            latitude: '-21.2',
            longitude: '-47.2',
            order: 1,
            state: 'delivered',
          },
          { accessKeys: [], isNext: false, latitude: 'x', longitude: '1', order: 3, state: 'open' },
        ],
        tripId: 'segredo',
        vehicleCategory: 'foguete',
      },
    ],
  }

  test('posição real, id de parada ou de viagem e placa nunca são copiados', () => {
    const routes = toDeliveryRoutes(payload)

    expect(JSON.stringify(routes)).not.toMatch(/segredo|sequence|stopId|tripId|ABC1D23/u)
    expect(Object.keys(routes[0] ?? {}).sort()).toEqual(['stops', 'vehicleCategory'])
  })

  test('as paradas saem pela ordem relativa, a ilegível some e a categoria nova vira unknown', () => {
    const [route] = toDeliveryRoutes(payload)

    expect(route?.stops.map((stop) => stop.order)).toEqual([1, 2])
    expect(route?.vehicleCategory).toBe('unknown')
  })

  test('corpo ilegível é rota nenhuma', () => {
    expect(toDeliveryRoutes(null)).toEqual([])
    expect(toDeliveryRoutes({ data: 'x' })).toEqual([])
    expect(toDeliveryRoutes({ data: [{ stops: [] }] })).toEqual([])
  })
})

describe('a ligação do mapa com a rota (spec 354 RF-B4)', () => {
  test('a seção do mapa só desenha a rota sem filtro e a lê do portal, nunca de geometria otimizada', () => {
    const section = read('src/modules/deliveries/DeliveriesMapSection.component.tsx')

    expect(section).toContain('useDeliveryRoutes(client)')
    expect(section).toContain('if (isFiltered ||')
    expect(section).not.toMatch(/geometry|polyline|optimi[sz]ed/iu)
  })

  test('a linha do mapa de ruas é um LineString só com os pontos das paradas, e o veículo anda por CSS', () => {
    const streetMap = read('src/components/StreetMap.component.tsx')
    const css = read('src/styles/streetMap.css')

    expect(streetMap).toContain("type: 'LineString'")
    expect(streetMap).toContain('line.map((point) => [point.longitude, point.latitude])')
    expect(css).toContain('.street-map__pin--route.is-next-stop')
    expect(css).toContain('.street-map__pin-vehicle')
    expect(read('src/modules/deliveries/shared/mapStatus.service.ts')).toContain(
      'MAP_ROUTE_LEGEND_NOTE',
    )
  })
})
