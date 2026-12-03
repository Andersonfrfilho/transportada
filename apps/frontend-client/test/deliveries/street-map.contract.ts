/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'

import {
  computeBounds,
  framedPoints,
  projectToBounds,
  type MapMarker,
} from '../../src/modules/deliveries/shared/mapBounds.service'
import { MAP_VIEWBOX_SIZE } from '../../src/modules/deliveries/shared/mapProjection.service'
import { resolveMapTilesUrl } from '../../src/modules/deliveries/shared/streetMapConfig.service'
import {
  buildPortalMapStyle,
  resolveGlyphsUrl,
} from '../../src/modules/deliveries/shared/streetMapStyle.service'

const TILES = 'https://map-tiles.example.test/map-tiles/area.pmtiles'

describe('o mapa de ruas do portal (spec 348 T2)', () => {
  test.each(['dark', 'light'] as const)('o estilo %s é válido para o MapLibre', (theme) => {
    // Estilo inválido faz o MapLibre emitir `error` e o mapa cai na grade: pega-se aqui, não na tela.
    expect(validateStyleMin(buildPortalMapStyle({ theme, tilesUrl: TILES }))).toEqual([])
  })

  test('nenhuma origem além da do map-tiles aparece no estilo (CA01)', () => {
    const style = JSON.stringify(buildPortalMapStyle({ theme: 'dark', tilesUrl: TILES }))
    const hosts = new Set([...style.matchAll(/https?:\/\/([^/"]+)/gu)].map((match) => match[1]))
    expect([...hosts]).toEqual(['map-tiles.example.test'])
  })

  test('os glifos vêm da origem do arquivo, em caminho absoluto', () => {
    expect(resolveGlyphsUrl(TILES)).toBe(
      'https://map-tiles.example.test/map-tiles/fonts/{fontstack}/{range}.pbf',
    )
  })

  test('sem variável (ou com valor ilegível) não há mapa de ruas — fica a grade (D3)', () => {
    expect(resolveMapTilesUrl(undefined)).toBeNull()
    expect(resolveMapTilesUrl('   ')).toBeNull()
    expect(resolveMapTilesUrl('/map-tiles/area.pmtiles')).toBeNull()
    expect(resolveMapTilesUrl('ftp://x.test/area.pmtiles')).toBeNull()
    expect(resolveMapTilesUrl(TILES)).toBe(TILES)
    expect(resolveMapTilesUrl('https://map-tiles.example.test')).toBe(TILES)
  })
})

const marker = (
  id: string,
  latitude: number,
  longitude: number,
  destination = false,
): MapMarker => ({
  destination: destination ? { latitude: latitude + 0.2, longitude: longitude + 0.2 } : null,
  id,
  label: id,
  point: { latitude, longitude },
  status: 'transit',
})

describe('a grade de fallback para várias cargas', () => {
  test('a caixa contém todos os pontos', () => {
    const bounds = computeBounds([
      { latitude: -21.1, longitude: -47.8 },
      { latitude: -22.3, longitude: -46.9 },
    ])
    expect(bounds).toEqual({ east: -46.9, north: -21.1, south: -22.3, west: -47.8 })
    expect(computeBounds([])).toBeNull()
  })

  test('o destino só entra no enquadramento da nota selecionada', () => {
    const markers = [marker('a', -21, -47, true), marker('b', -22, -46, true)]
    expect(framedPoints(markers, 'a')).toHaveLength(3)
    expect(framedPoints(markers, null)).toHaveLength(2)
  })

  test('todo ponto cai dentro do desenho, o norte sobe e o leste vai à direita', () => {
    const markers = [marker('a', -21, -47), marker('b', -22.4, -45.9)]
    const bounds = computeBounds(markers.map((item) => item.point))
    if (bounds === null) throw new Error('caixa vazia')
    const [a, b] = markers.map((item) => projectToBounds({ bounds, point: item.point }))
    for (const projected of [a, b]) {
      expect(projected?.x).toBeGreaterThanOrEqual(0)
      expect(projected?.x).toBeLessThanOrEqual(MAP_VIEWBOX_SIZE)
      expect(projected?.y).toBeGreaterThanOrEqual(0)
      expect(projected?.y).toBeLessThanOrEqual(MAP_VIEWBOX_SIZE)
    }
    expect(a!.y).toBeLessThan(b!.y)
    expect(a!.x).toBeLessThan(b!.x)
  })

  test('uma carga só cai no centro, sem dividir por zero', () => {
    const point = { latitude: -21.2, longitude: -47.8 }
    const bounds = computeBounds([point])
    if (bounds === null) throw new Error('caixa vazia')
    expect(projectToBounds({ bounds, point })).toEqual({
      x: MAP_VIEWBOX_SIZE / 2,
      y: MAP_VIEWBOX_SIZE / 2,
    })
  })
})
