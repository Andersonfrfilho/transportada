/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { StyleSpecification } from 'maplibre-gl'

/**
 * Estilo do mapa de ruas do portal (spec 348 T2, ADR-0050 §5). Lê o **mesmo** PMTiles do painel
 * (`map-tiles`, esquema OpenMapTiles) e é um recorte do estilo do `vectorBasemap.service.ts` dele:
 * água, mata, mancha urbana, vias, nome de rua e de cidade, edificação. Sem radar, pedágio e número
 * de porta — são do roteiro do escritório, não de quem espera a carga.
 *
 * ⚠️ **Nenhuma origem sai daqui além da do `map-tiles`**: telha e glifo moram nele. Um contrato
 * varre o estilo montado e recusa qualquer outro host.
 *
 * As cores são valores copiados do painel (`--color-basemap-*`), não tokens: o MapLibre pinta em
 * WebGL e não enxerga `var(--…)`, e o portal ainda não tem a paleta de mapa na folha de estilo.
 */
export type PortalMapTheme = 'dark' | 'light'

type Palette = Readonly<
  Record<
    'agua' | 'rodovia' | 'rotulo' | 'secundaria' | 'terra' | 'troncal' | 'verde' | 'via' | 'relevo',
    string
  >
>

const PALETTES: Readonly<Record<PortalMapTheme, Palette>> = {
  dark: {
    agua: '#1c6c84',
    relevo: '#1c2b33',
    rodovia: '#c2382f',
    rotulo: '#f2efe9',
    secundaria: '#d9b13c',
    terra: '#10222c',
    troncal: '#d58a47',
    verde: '#6aae8c',
    via: '#8fa3ad',
  },
  light: {
    agua: '#17298a',
    relevo: '#eef0f2',
    rodovia: '#c2382f',
    rotulo: '#10222c',
    secundaria: '#d9b13c',
    terra: '#f2efe9',
    troncal: '#d58a47',
    verde: '#6aae8c',
    via: '#10222c',
  },
}

/** A pilha de fonte embarcada na imagem do `map-tiles`; outro nome apaga todo rótulo. */
const FONT_STACK = 'Noto Sans Regular'
const SOURCE = 'basemap'
const GLYPHS_PATH = '/map-tiles/fonts/{fontstack}/{range}.pbf'

/** Os glifos moram na origem do arquivo de telha — sempre absoluta: o portal não os serve. */
export function resolveGlyphsUrl(tilesUrl: string): string {
  return `${new URL(tilesUrl).origin}${GLYPHS_PATH}`
}

export function buildPortalMapStyle(input: {
  readonly theme: PortalMapTheme
  readonly tilesUrl: string
}): StyleSpecification {
  const { agua, relevo, rodovia, rotulo, secundaria, terra, troncal, verde, via } =
    PALETTES[input.theme]

  return {
    version: 8,
    glyphs: resolveGlyphsUrl(input.tilesUrl),
    sources: { [SOURCE]: { type: 'vector', url: `pmtiles://${input.tilesUrl}` } },
    layers: [
      { id: 'terra', type: 'background', paint: { 'background-color': terra } },
      {
        id: 'vegetacao',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'landcover',
        paint: { 'fill-color': verde, 'fill-opacity': 0.22 },
      },
      {
        id: 'area-construida',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'landuse',
        paint: { 'fill-color': relevo, 'fill-opacity': 0.9 },
      },
      {
        id: 'parque',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'park',
        paint: { 'fill-color': verde, 'fill-opacity': 0.14 },
      },
      {
        id: 'agua',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'water',
        paint: { 'fill-color': agua, 'fill-opacity': 0.3 },
      },
      {
        id: 'curso-dagua',
        type: 'line',
        source: SOURCE,
        'source-layer': 'waterway',
        paint: {
          'line-color': agua,
          'line-opacity': 0.7,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 2],
        },
      },
      {
        id: 'via-menor',
        type: 'line',
        source: SOURCE,
        'source-layer': 'transportation',
        filter: [
          '!',
          [
            'in',
            ['get', 'class'],
            ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']],
          ],
        ],
        minzoom: 12,
        paint: {
          'line-color': via,
          'line-opacity': 0.4,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.4, 16, 2.5],
        },
      },
      {
        id: 'via-media',
        type: 'line',
        source: SOURCE,
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
        minzoom: 8,
        paint: {
          'line-color': ['match', ['get', 'class'], 'secondary', secundaria, via],
          'line-opacity': 0.85,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 12, 1.2, 16, 3.5],
        },
      },
      {
        id: 'via-principal',
        type: 'line',
        source: SOURCE,
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        paint: {
          'line-color': ['match', ['get', 'class'], 'motorway', rodovia, troncal],
          'line-opacity': 1,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.9, 11, 2.2, 16, 6],
        },
      },
      {
        id: 'nome-da-via',
        type: 'symbol',
        source: SOURCE,
        'source-layer': 'transportation_name',
        minzoom: 13,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']],
          'text-font': [FONT_STACK],
          'symbol-spacing': 250,
          'text-size': 10,
        },
        paint: { 'text-color': rotulo, 'text-halo-color': terra, 'text-halo-width': 1.4 },
      },
      {
        id: 'cidade',
        type: 'symbol',
        source: SOURCE,
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village']]],
        layout: {
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']],
          'text-font': [FONT_STACK],
          'symbol-sort-key': ['get', 'rank'],
          'text-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            6,
            ['interpolate', ['linear'], ['get', 'rank'], 1, 13, 8, 10, 18, 8.5],
            10,
            ['interpolate', ['linear'], ['get', 'rank'], 1, 15, 8, 12, 18, 10],
            14,
            ['interpolate', ['linear'], ['get', 'rank'], 1, 19, 8, 15, 18, 12.5],
          ],
          'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'],
          'text-radial-offset': 0.4,
          'text-justify': 'auto',
          'text-padding': 1,
          'text-max-width': 8,
        },
        paint: { 'text-color': rotulo, 'text-halo-color': terra, 'text-halo-width': 1.4 },
      },
      {
        id: 'divisa',
        type: 'line',
        source: SOURCE,
        'source-layer': 'boundary',
        filter: ['<=', ['get', 'admin_level'], 8],
        paint: {
          'line-color': via,
          'line-dasharray': [3, 2],
          'line-opacity': 0.35,
          'line-width': 0.8,
        },
      },
      {
        id: 'edificacao',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'building',
        minzoom: 14,
        paint: { 'fill-color': via, 'fill-opacity': 0.16 },
      },
      {
        id: 'nome-da-agua',
        type: 'symbol',
        source: SOURCE,
        'source-layer': 'water_name',
        minzoom: 10,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']],
          'text-font': [FONT_STACK],
          'text-size': 10,
        },
        paint: { 'text-color': agua, 'text-halo-color': terra, 'text-halo-width': 1.2 },
      },
    ],
  }
}
