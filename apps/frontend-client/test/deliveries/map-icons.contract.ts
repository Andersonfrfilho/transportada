/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import { ICON_PATHS } from '../../src/components/ui/icon'
import { VEHICLE_GLYPH } from '../../src/modules/deliveries/shared/mapIcons.constant'
import type { MapMarker } from '../../src/modules/deliveries/shared/mapBounds.service'
import {
  groupMarkers,
  isMarkerGroupId,
} from '../../src/modules/deliveries/shared/mapMarkerGroups.service'
import {
  MAP_STATUS_GLYPH,
  MAP_STATUS_LABEL,
  MAP_STATUS_ORDER,
  MAP_VEHICLE_LABEL,
  MAP_VEHICLE_LEGEND_NOTE,
  MAP_VEHICLE_ORDER,
  mapStatusGlyph,
  resolveMapVehicleCategory,
  type MapStatus,
} from '../../src/modules/deliveries/shared/mapStatus.service'
import { toDeliveries } from '../../src/modules/shared/portalResponse.validation'

const STREET_MAP_CSS = readFileSync(
  new URL('../../src/styles/streetMap.css', import.meta.url),
  'utf8',
)

const KEY = JSON.stringify

describe('ícone por status do mapa (spec 354 RF-B3)', () => {
  test('cada status tem ícone próprio e nome na legenda', () => {
    const glyphs = MAP_STATUS_ORDER.map((status) => KEY(MAP_STATUS_GLYPH[status]))
    expect(new Set(glyphs).size).toBe(MAP_STATUS_ORDER.length)
    for (const status of MAP_STATUS_ORDER) expect(MAP_STATUS_LABEL[status]).not.toBe('')
  })

  test('entregue mantém o ícone de conclusão e devolvida a seta, atrasada o alerta', () => {
    expect(MAP_STATUS_GLYPH.delivered).toEqual(ICON_PATHS.check)
    expect(MAP_STATUS_GLYPH.late).toEqual(ICON_PATHS.alert)
    expect(MAP_STATUS_GLYPH.separated).toEqual(ICON_PATHS.package)
    expect(MAP_STATUS_GLYPH.returned).toHaveLength(2)
  })

  test('só "a caminho" troca de ícone com o veículo; os outros ignoram a categoria', () => {
    for (const status of MAP_STATUS_ORDER.filter((item) => item !== 'transit')) {
      expect(mapStatusGlyph({ status, vehicleCategory: 'van' })).toEqual(MAP_STATUS_GLYPH[status])
    }
    expect(mapStatusGlyph({ status: 'transit', vehicleCategory: 'motorcycle' })).toEqual(
      ICON_PATHS['vehicle-motorcycle'],
    )
  })

  test.each([
    ['motorcycle', 'vehicle-motorcycle'],
    ['utility', 'vehicle-utility'],
    ['van', 'vehicle-van'],
    ['truck', 'vehicle-truck'],
    ['semitrailer', 'vehicle-tractor-unit'],
  ] as const)('a categoria %s desenha %s', (category, icon) => {
    expect(mapStatusGlyph({ status: 'transit', vehicleCategory: category })).toEqual(
      ICON_PATHS[icon],
    )
  })

  test('categoria desconhecida, ausente ou nova cai no caminhão genérico', () => {
    for (const category of ['unknown', 'tipo-novo', '', null, undefined]) {
      expect(resolveMapVehicleCategory(category)).toBe('unknown')
      expect(mapStatusGlyph({ status: 'transit', vehicleCategory: category })).toEqual(
        ICON_PATHS['vehicle-truck'],
      )
    }
  })

  test('a legenda de "a caminho" diz que o ícone segue o veículo', () => {
    expect(MAP_STATUS_LABEL.transit).toBe('Despachada / a caminho')
    expect(MAP_VEHICLE_LEGEND_NOTE).toContain('segue o tipo do veículo')
  })
})

describe('legenda dos ícones de veículo', () => {
  test('toda categoria com ícone próprio tem nome na legenda, com van e Fiorino explícitas', () => {
    const drawn = Object.keys(VEHICLE_GLYPH).filter((category) => category !== 'unknown')
    expect([...MAP_VEHICLE_ORDER].map(String).sort()).toEqual(drawn.sort())
    for (const category of MAP_VEHICLE_ORDER) expect(MAP_VEHICLE_LABEL[category]).not.toBe('')
    expect(MAP_VEHICLE_LABEL.van).toBe('Van')
    expect(MAP_VEHICLE_LABEL.utility).toContain('Fiorino')
  })
})

describe('animação e tamanho do pino (spec 354 RF-B3)', () => {
  test('só o veículo anima, por CSS, e para com movimento reduzido', () => {
    expect(STREET_MAP_CSS).toMatch(/\.street-map__vehicle\s*\{\s*animation: street-map-drive/u)
    const reduced = STREET_MAP_CSS.slice(STREET_MAP_CSS.indexOf('prefers-reduced-motion'))
    expect(reduced).toContain('.street-map__vehicle')
    expect(reduced).toContain('animation: none')
    expect(STREET_MAP_CSS).not.toContain('unsafe-inline')
  })

  test('o pino tem >= 32 px no desktop e 44 px no celular', () => {
    const desktop = /--pin-size:\s*([\d.]+)rem;\s*\n\s*\n\s*align-items/u.exec(STREET_MAP_CSS)
    const touch =
      /@media \(max-width: 40rem\), \(pointer: coarse\)\s*\{\s*\.street-map__pin\s*\{\s*--pin-size:\s*([\d.]+)rem/u.exec(
        STREET_MAP_CSS,
      )
    expect(Number(desktop?.[1]) * 16).toBeGreaterThanOrEqual(32)
    expect(Number(touch?.[1]) * 16).toBeGreaterThanOrEqual(44)
  })
})

const marker = (id: string, latitude: number, longitude: number, status: MapStatus): MapMarker => ({
  destination: null,
  id,
  label: `NF ${id}`,
  point: { latitude, longitude },
  status,
})

describe('pinos coincidentes viram um grupo com contador (spec 354 RF-B3)', () => {
  test('coordenadas iguais ou a ~100 m viram um pino só com as notas dentro', () => {
    const grouped = groupMarkers({
      markers: [
        marker('1', -21.2, -47.8, 'transit'),
        marker('2', -21.2, -47.8, 'late'),
        marker('3', -21.20004, -47.80004, 'delivered'),
        marker('4', -22.5, -47.1, 'received'),
      ],
      selectedId: null,
    })

    expect(grouped).toHaveLength(2)
    const group = grouped.find((item) => isMarkerGroupId(item.id))
    expect(group?.members?.map((member) => member.id)).toEqual(['1', '2', '3'])
    expect(group?.label).toBe('3 notas neste ponto')
    expect(group?.status).toBe('late')
    expect(grouped.find((item) => item.id === '4')?.members).toBeUndefined()
  })

  test('a nota selecionada fica solta, para a pessoa vê-la', () => {
    const grouped = groupMarkers({
      markers: [marker('1', -21.2, -47.8, 'transit'), marker('2', -21.2, -47.8, 'transit')],
      selectedId: '2',
    })

    expect(grouped.map((item) => item.id)).toEqual(['1', '2'])
  })

  test('notas em pontos distintos nunca se agrupam', () => {
    const grouped = groupMarkers({
      markers: [marker('1', -21.2, -47.8, 'transit'), marker('2', -21.3, -47.8, 'transit')],
      selectedId: null,
    })

    expect(grouped).toHaveLength(2)
    expect(grouped.every((item) => item.members === undefined)).toBe(true)
  })

  test('o mapa agrupa antes de desenhar e a lista abre a nota', () => {
    const map = readFileSync(
      new URL('../../src/components/DeliveriesMap.component.tsx', import.meta.url),
      'utf8',
    )

    expect(map).toContain('groupMarkers(')
    expect(map).toContain('isMarkerGroupId(id)')
    expect(map).toContain('aria-label="Notas neste ponto"')
  })
})

describe('escopo: a resposta do portal só leva a categoria do veículo (spec 354 RF-B3)', () => {
  const row = {
    accessKey: '3'.repeat(44),
    deliveredAt: null,
    destinationCity: null,
    destinationPoint: null,
    destinationState: null,
    estimatedArrivalAt: null,
    issuedAt: '2026-12-01T09:00:00.000Z',
    lastEvent: null,
    loadedAt: null,
    number: '1',
    plate: 'ABC1D23',
    recipientName: null,
    returnReason: null,
    separationStatus: null,
    series: '1',
    totalValue: '1.00',
    tripStatus: null,
    vehicleCategory: 'van',
  }

  test('a categoria vem da lista fechada e a placa nunca é copiada', () => {
    const [parsed] = toDeliveries({ data: [row] })

    expect(parsed?.vehicleCategory).toBe('van')
    expect(JSON.stringify(parsed)).not.toContain('ABC1D23')
    expect(Object.keys(parsed ?? {})).not.toContain('plate')
  })

  test('categoria fora da lista (ou ausente) vira unknown', () => {
    expect(
      toDeliveries({ data: [{ ...row, vehicleCategory: 'foguete' }] })[0]?.vehicleCategory,
    ).toBe('unknown')
    const withoutCategory = Object.fromEntries(
      Object.entries(row).filter(([key]) => key !== 'vehicleCategory'),
    )
    expect(toDeliveries({ data: [withoutCategory] })[0]?.vehicleCategory).toBe('unknown')
  })
})
