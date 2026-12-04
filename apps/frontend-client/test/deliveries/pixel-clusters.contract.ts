/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import type { MapMarker } from '../../src/modules/deliveries/shared/mapBounds.service'
import {
  clusterMarkersByScreenDistance,
  clusterRadiusPixels,
  isPixelCluster,
  PIN_SIZE_PIXELS,
  type ProjectedMarker,
} from '../../src/modules/deliveries/shared/mapPixelClusters.service'

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

function item(id: string, x: number, y: number, extra: Partial<MapMarker> = {}): ProjectedMarker {
  return {
    marker: {
      destination: null,
      id,
      label: `NF ${id}`,
      point: { latitude: -21 - y / 1000, longitude: -47 + x / 1000 },
      status: 'transit',
      ...extra,
    },
    x,
    y,
  }
}

describe('agrupamento por distância na tela (spec 354 T6.9)', () => {
  test('o raio é o pino mais 8 px de folga, e o do celular acompanha o pino de 44 px', () => {
    expect(clusterRadiusPixels(false)).toBe(PIN_SIZE_PIXELS.regular + 8)
    expect(clusterRadiusPixels(true)).toBe(PIN_SIZE_PIXELS.compact + 8)
    expect(clusterRadiusPixels(false)).toBeGreaterThanOrEqual(40)
  })

  test('pinos a 20 e 40 px se juntam; um a mais de um raio fica solto', () => {
    const result = clusterMarkersByScreenDistance({
      items: [item('a', 0, 0), item('b', 20, 0), item('c', 0, 40), item('d', 300, 300)],
      radius: 44,
      selectedId: null,
    })

    expect(result).toHaveLength(2)
    const cluster = result.find(isPixelCluster)
    expect(cluster?.members?.map((member) => member.id)).toEqual(['a', 'b', 'c'])
    expect(cluster?.label).toBe('3 notas nesta região')
    expect(result.find((marker) => marker.id === 'd')?.members).toBeUndefined()
  })

  test('grupo que já tem notas dentro não perde nenhuma ao se juntar a outro pino', () => {
    const inner = item('x', 0, 0).marker
    const group = item('g', 0, 0, { id: 'group:0:0', members: [inner, inner] })
    const result = clusterMarkersByScreenDistance({
      items: [group, item('b', 10, 0)],
      radius: 44,
      selectedId: null,
    })

    expect(result).toHaveLength(1)
    expect(result[0]?.members).toHaveLength(3)
  })

  test('dois pinos comuns do resultado nunca ficam a menos de um raio (varredura de 400 pontos)', () => {
    let seed = 7
    const random = (): number => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const items = Array.from({ length: 400 }, (_, index) =>
      item(`n${String(index).padStart(3, '0')}`, random() * 700, random() * 500),
    )
    const radius = clusterRadiusPixels(true)
    const result = clusterMarkersByScreenDistance({ items, radius, selectedId: null })
    const positions = result.map((marker) =>
      items.find((entry) => entry.marker.id === marker.id.replace('group:px:', '')),
    )

    for (const [index, first] of positions.entries()) {
      for (const second of positions.slice(index + 1)) {
        expect(
          Math.hypot((first?.x ?? 0) - (second?.x ?? 0), (first?.y ?? 0) - (second?.y ?? 0)),
        ).toBeGreaterThan(radius)
      }
    }
    expect(
      result.flatMap((marker) => marker.members?.map((member) => member.id) ?? [marker.id]),
    ).toHaveLength(400)
  })

  test('a nota selecionada e a parada numerada da rota ficam soltas', () => {
    const result = clusterMarkersByScreenDistance({
      items: [
        item('a', 0, 0),
        item('b', 5, 0),
        item('c', 8, 0, { routeOrder: 1 }),
        item('d', 9, 0),
      ],
      radius: 44,
      selectedId: 'a',
    })

    expect(result.map((marker) => marker.id).sort()).toEqual(['a', 'c', 'group:px:b'])
    expect(result.find((marker) => marker.id === 'c')?.routeOrder).toBe(1)
  })

  test('o mapa de ruas reagrupa a cada zoom e o clique aproxima ou lista, sem perder o teclado', () => {
    const map = read('src/components/StreetMap.component.tsx')

    expect(map).toContain("map.on('zoomend'")
    expect(map).toContain('clusterMarkersByScreenDistance(')
    expect(map).toContain('map.fitBounds(')
    expect(map).toContain('onGroupOpen?.(item)')
    expect(map).toContain("document.createElement('button')")
    expect(read('src/components/DeliveriesMap.component.tsx')).toContain('markers={markers}')
  })
})
