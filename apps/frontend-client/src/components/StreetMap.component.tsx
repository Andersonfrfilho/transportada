/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useRef, useState } from 'react'
import {
  Map as MapLibreMap,
  Marker,
  addProtocol,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl'
import { Protocol } from 'pmtiles'

/** O CSS do MapLibre posiciona o contêiner do canvas; sem ele todo marcador empilha abaixo do mapa. */
import 'maplibre-gl/dist/maplibre-gl.css'
/** `?url` é resolvido pelo Vite; no build o worker vem do `define` do plugin (ver abaixo). */
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

import {
  computeBounds,
  framedPoints,
  type MapMarker,
} from '@/modules/deliveries/shared/mapBounds.service'
import {
  clusterMarkersByScreenDistance,
  clusterRadiusPixels,
  isPixelCluster,
} from '@/modules/deliveries/shared/mapPixelClusters.service'
import { mapStatusGlyph } from '@/modules/deliveries/shared/mapStatus.service'
import type { Point } from '@/modules/deliveries/shared/mapProjection.service'
import { useEffectiveColorTheme } from '@/modules/shared/useEffectiveColorTheme.hook'
import { MAP_TILES_URL } from '@/modules/deliveries/shared/streetMapConfig.service'
import { buildPortalMapStyle } from '@/modules/deliveries/shared/streetMapStyle.service'

/**
 * ⚠️ Registrado no **escopo do módulo**, não dentro do efeito: o estilo carrega `pmtiles://…` assim
 * que o mapa nasce, e sem o protocolo o navegador trata o esquema como desconhecido e a CSP o bloqueia
 * (canvas preto, erro de CSP numa URL que ninguém escreveu assim). No build o worker vem de
 * `__MAPLIBRE_WORKER_URL__`, nunca do `?url`: o `?url` copia só o worker e o `shared` ao lado dele
 * caía no `index.html` (15/09/2026).
 */
setWorkerUrl(
  typeof __MAPLIBRE_WORKER_URL__ === 'string' ? __MAPLIBRE_WORKER_URL__ : maplibreWorkerUrl,
)
addProtocol('pmtiles', new Protocol().tile)

const FIT_PADDING = 56
const FIT_MAX_ZOOM = 14
const MOVE_MS = 900
const LOAD_TIMEOUT_MS = 15_000
/** Acima disso o zoom já não separa pontos próximos: o grupo abre a lista das notas. */
const CLUSTER_ZOOM_LIMIT = 17
/** Dois pontos a menos de ~1 m são o mesmo ponto: zoom nenhum os separa. */
const SAME_POINT_DEGREES = 0.00001
const COMPACT_PIN_QUERY = '(max-width: 40rem), (pointer: coarse)'

type StreetMapProps = Readonly<{
  ariaLabel: string
  className?: string | undefined
  /** O mapa não subiu (sem WebGL, arquivo ausente): o chamador volta à grade (D3). */
  onFailure: () => void
  /** Grupo que o zoom não separa (mesmo ponto) ou parada de rota com várias notas: abre a lista. */
  onGroupOpen?: ((group: MapMarker) => void) | undefined
  onSelect?: ((id: string) => void) | undefined
  markers: readonly MapMarker[]
  /** Linhas retas entre as paradas do próprio contratante (rota numerada, spec 354 RF-B4). */
  routeLines: readonly (readonly Point[])[]
  selectedId: string | null
}>

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

type MarkerEntry = {
  destination: Marker | null
  marker: Marker
  pin: HTMLButtonElement
  /** O marcador de dados que o pino mostra agora (o agrupamento muda com o zoom). */
  current: MapMarker
  /** Chave do desenho já aplicado (status, veículo, contador): só refaz o ícone quando muda. */
  appearance: string | null
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

const ROUTE_SOURCE_ID = 'delivery-routes'
const ROUTE_LAYER_ID = 'delivery-routes-line'
/** A cor da linha acompanha o cobre do tema: o paint do MapLibre não lê variável de CSS. */
const ROUTE_LINE_COLOR = { dark: '#d58a47', light: '#a35a1b' } as const

type RouteLayerState = { appliedLines: readonly (readonly Point[])[] | null }

/** Fonte e camada da linha da rota: refeitas quando o estilo recarrega (troca de tema apaga as camadas). */
function applyRouteLines(input: {
  readonly lines: readonly (readonly Point[])[]
  readonly map: MapLibreMap
  readonly state: RouteLayerState
  readonly theme: 'dark' | 'light'
}): void {
  const { lines, map, state, theme } = input
  if (!map.isStyleLoaded()) return
  const source = map.getSource<GeoJSONSource>(ROUTE_SOURCE_ID)
  if (source !== undefined && state.appliedLines === lines) return
  const data = {
    features: lines.map((line) => ({
      geometry: {
        coordinates: line.map((point) => [point.longitude, point.latitude]),
        type: 'LineString' as const,
      },
      properties: {},
      type: 'Feature' as const,
    })),
    type: 'FeatureCollection' as const,
  }
  state.appliedLines = lines
  if (source !== undefined) {
    void source.setData(data)
    return
  }
  map.addSource(ROUTE_SOURCE_ID, { data, type: 'geojson' })
  map.addLayer({
    id: ROUTE_LAYER_ID,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ROUTE_LINE_COLOR[theme], 'line-opacity': 0.85, 'line-width': 3 },
    source: ROUTE_SOURCE_ID,
    type: 'line',
  })
}

/** Glifo do status (ou do veículo, em "a caminho") dentro do pino; só o veículo anima. */
function buildPinGlyph(marker: Pick<MapMarker, 'status' | 'vehicleCategory'>): SVGSVGElement {
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg')
  svg.setAttribute('class', 'street-map__pin-glyph')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const group = document.createElementNS(SVG_NAMESPACE, 'g')
  if (marker.status === 'transit') group.setAttribute('class', 'street-map__vehicle')
  for (const path of mapStatusGlyph(marker)) {
    const element = document.createElementNS(SVG_NAMESPACE, 'path')
    element.setAttribute('d', path)
    group.append(element)
  }
  svg.append(group)

  return svg
}

function buildPinCount(count: number): HTMLSpanElement {
  const badge = document.createElement('span')
  badge.className = 'street-map__pin-count'
  badge.setAttribute('aria-hidden', 'true')
  badge.textContent = String(count)

  return badge
}

function buildPinOrder(order: number): HTMLSpanElement {
  const label = document.createElement('span')
  label.className = 'street-map__pin-order'
  label.setAttribute('aria-hidden', 'true')
  label.textContent = String(order)

  return label
}

/** O veículo sobre a próxima parada: o ícone do tipo da viagem, animado como o pino de "a caminho". */
function buildPinVehicle(marker: MapMarker): HTMLSpanElement {
  const badge = document.createElement('span')
  badge.className = 'street-map__pin-vehicle'
  badge.append(buildPinGlyph({ status: 'transit', vehicleCategory: marker.vehicleCategory }))

  return badge
}

function buildPinContent(marker: MapMarker): readonly Node[] {
  const count = marker.members?.length
  const isRouteStop = marker.routeOrder !== undefined

  return [
    // O ícone da situação é o destaque do pino; a ordem da parada é secundária (selo no canto).
    buildPinGlyph(marker),
    ...(isRouteStop ? [buildPinOrder(marker.routeOrder)] : []),
    ...(isRouteStop && marker.isNextStop === true ? [buildPinVehicle(marker)] : []),
    ...(count === undefined ? [] : [buildPinCount(count)]),
  ]
}

function pinAppearance(marker: MapMarker): string {
  return [
    marker.status,
    marker.vehicleCategory ?? '',
    marker.members?.length ?? 1,
    marker.routeOrder ?? '',
    marker.isNextStop === true,
  ].join('|')
}

export default function StreetMap({
  ariaLabel,
  className,
  markers,
  onFailure,
  onGroupOpen,
  onSelect,
  routeLines,
  selectedId,
}: StreetMapProps) {
  const [zoomTick, setZoomTick] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const entriesRef = useRef(new globalThis.Map<string, MarkerEntry>())
  const framedKeyRef = useRef('')
  const failureRef = useRef(onFailure)
  const selectRef = useRef(onSelect)
  const groupOpenRef = useRef(onGroupOpen)
  const theme = useEffectiveColorTheme()
  const themeRef = useRef(theme)
  const routeLinesRef = useRef(routeLines)
  const routeStateRef = useRef<RouteLayerState>({ appliedLines: null })
  const appliedThemeRef = useRef(theme)
  themeRef.current = theme
  routeLinesRef.current = routeLines
  failureRef.current = onFailure
  selectRef.current = onSelect
  groupOpenRef.current = onGroupOpen

  /** Nasce uma vez; troca de tema refaz só o estilo. */
  useEffect(() => {
    const container = containerRef.current
    if (container === null || MAP_TILES_URL === null) {
      failureRef.current()
      return undefined
    }
    const tilesUrl = MAP_TILES_URL
    let hasLoaded = false
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        /**
         * Atribuição por extenso, nunca `compact`: o ícone do botão compacto é um `data:` SVG que a
         * CSP do portal (`img-src 'self'`) bloqueia — ficava um botão em branco. O texto basta.
         */
        attributionControl: {
          compact: false,
          customAttribution: '© OpenStreetMap contributors',
        },
        container,
        center: [-47.8, -21.2],
        style: buildPortalMapStyle({ theme: themeRef.current, tilesUrl }),
        zoom: 8,
      })
    } catch {
      failureRef.current()
      return undefined
    }
    mapRef.current = map
    map.on('load', () => {
      hasLoaded = true
    })
    /** O agrupamento é por distância na tela: refaz-se quando o zoom ou o tamanho do mapa mudam. */
    const reclusterOnView = (): void => setZoomTick((tick) => tick + 1)
    map.on('zoomend', reclusterOnView)
    map.on('resize', reclusterOnView)
    /** O estilo recarregado (troca de tema) apaga a camada da rota; refaz-se a cada `styledata`. */
    const routeState = routeStateRef.current
    map.on('styledata', () => {
      if (map.getSource(ROUTE_SOURCE_ID) === undefined) routeState.appliedLines = null
      applyRouteLines({
        lines: routeLinesRef.current,
        map,
        state: routeState,
        theme: themeRef.current,
      })
    })
    /**
     * Arquivo ausente ou ilegível: o erro da fonte do mapa (`basemap`) derruba para a grade. Erro de
     * glifo ou de uma telha solta não derruba — o mapa segue legível sem aquele rótulo. E, se nada
     * carregar em 15 s (estilo travado, rede morta), a grade também assume: nunca tela em branco.
     */
    map.on('error', (event) => {
      if ((event as { sourceId?: string }).sourceId === 'basemap' && !hasLoaded) {
        failureRef.current()
      }
    })
    const loadTimeout = window.setTimeout(() => {
      if (!hasLoaded) failureRef.current()
    }, LOAD_TIMEOUT_MS)

    const entries = entriesRef.current
    return () => {
      window.clearTimeout(loadTimeout)
      for (const entry of entries.values()) {
        entry.marker.remove()
        entry.destination?.remove()
      }
      entries.clear()
      framedKeyRef.current = ''
      map.remove()
      mapRef.current = null
    }
  }, [])

  /** Troca de tema (botão ou sistema) refaz só o estilo; marcadores e enquadramento ficam. */
  useEffect(() => {
    const tilesUrl = MAP_TILES_URL
    if (mapRef.current === null || tilesUrl === null) return
    if (appliedThemeRef.current === theme) return
    appliedThemeRef.current = theme
    mapRef.current.setStyle(buildPortalMapStyle({ theme, tilesUrl }))
  }, [theme])

  /** A linha da rota acompanha os dados novos sem refazer o mapa. */
  useEffect(() => {
    const map = mapRef.current
    if (map === null) return
    applyRouteLines({ lines: routeLines, map, state: routeStateRef.current, theme })
  }, [routeLines, theme])

  /** Marcadores: criados/removidos pelo id, movidos por interpolação quando a posição muda. */
  useEffect(() => {
    const map = mapRef.current
    if (map === null) return
    const entries = entriesRef.current
    const displayed = clusterMarkersByScreenDistance({
      items: markers.map((marker) => {
        const projected = map.project([marker.point.longitude, marker.point.latitude])
        return { marker, x: projected.x, y: projected.y }
      }),
      radius: clusterRadiusPixels(window.matchMedia(COMPACT_PIN_QUERY).matches),
      selectedId,
    })
    const ids = new Set(displayed.map((marker) => marker.id))

    for (const [id, entry] of entries) {
      if (ids.has(id)) continue
      entry.marker.remove()
      entry.destination?.remove()
      entries.delete(id)
    }

    for (const item of displayed) {
      const target: [number, number] = [item.point.longitude, item.point.latitude]
      const existing = entries.get(item.id)
      if (existing === undefined) {
        const pin = document.createElement('button')
        pin.type = 'button'
        pin.className = 'street-map__pin'
        pin.addEventListener('click', () => {
          const current = entries.get(item.id)?.current
          if (current === undefined) return
          activatePin({
            item: current,
            map,
            onGroupOpen: groupOpenRef.current,
            onSelect: selectRef.current,
          })
        })
        const marker = new Marker({ anchor: 'center', element: pin }).setLngLat(target).addTo(map)
        entries.set(item.id, { appearance: null, current: item, destination: null, marker, pin })
      } else {
        existing.current = item
        glide(existing.marker, target)
      }
      const entry = entries.get(item.id)
      if (entry === undefined) continue
      const appearance = pinAppearance(item)
      if (entry.appearance !== appearance) {
        entry.pin.replaceChildren(...buildPinContent(item))
        entry.pin.dataset.status = item.status
        entry.pin.classList.toggle('street-map__pin--group', item.members !== undefined)
        entry.pin.dataset.cluster = String(isPixelCluster(item))
        entry.pin.classList.toggle('street-map__pin--route', item.routeOrder !== undefined)
        entry.pin.classList.toggle('is-next-stop', item.isNextStop === true)
        entry.appearance = appearance
      }
      entry.pin.setAttribute('aria-label', item.label)
      entry.pin.classList.toggle('is-selected', item.id === selectedId)
      entry.pin.classList.toggle('street-map__pin--destination', item.kind === 'destination')
      entry.pin.title = item.label
      entry.pin.setAttribute('aria-pressed', String(item.id === selectedId))

      const showDestination = item.id === selectedId && item.destination !== null
      if (showDestination && entry.destination === null && item.destination !== null) {
        const square = document.createElement('div')
        square.className = 'street-map__destination'
        square.setAttribute('role', 'img')
        square.setAttribute('aria-label', 'Destino')
        entry.destination = new Marker({ element: square })
          .setLngLat([item.destination.longitude, item.destination.latitude])
          .addTo(map)
      } else if (!showDestination && entry.destination !== null) {
        entry.destination.remove()
        entry.destination = null
      }
    }

    /** Reenquadra só quando o conjunto de notas ou o selecionado muda — não a cada minuto de ping. */
    const framedKey = `${markers
      .map((marker) => marker.id)
      .sort()
      .join(',')}|${selectedId ?? ''}`
    if (framedKey === framedKeyRef.current) return
    framedKeyRef.current = framedKey
    const bounds = computeBounds(framedPoints(markers, selectedId))
    if (bounds === null) return
    const duration = prefersReducedMotion() ? 0 : MOVE_MS
    map.fitBounds(
      [
        [bounds.west, bounds.south],
        [bounds.east, bounds.north],
      ],
      { duration, maxZoom: FIT_MAX_ZOOM, padding: FIT_PADDING },
    )
  }, [markers, selectedId, zoomTick])

  return (
    <div
      aria-label={ariaLabel}
      className={`street-map${className === undefined ? '' : ` ${className}`}`}
      ref={containerRef}
      role="group"
    />
  )
}

type ActivatePinParams = Readonly<{
  item: MapMarker
  map: MapLibreMap
  onGroupOpen: ((group: MapMarker) => void) | undefined
  onSelect: ((id: string) => void) | undefined
}>

/** Pino solto abre a nota; grupo aproxima o mapa até separar as notas e, se não separa, lista-as. */
function activatePin({ item, map, onGroupOpen, onSelect }: ActivatePinParams): void {
  if (item.members === undefined) {
    onSelect?.(item.id)
    return
  }
  const bounds = computeBounds(item.members.map((member) => member.point))
  const isInseparable =
    item.routeOrder !== undefined ||
    bounds === null ||
    map.getZoom() >= CLUSTER_ZOOM_LIMIT ||
    (bounds.east - bounds.west < SAME_POINT_DEGREES &&
      bounds.north - bounds.south < SAME_POINT_DEGREES)
  if (isInseparable) {
    onGroupOpen?.(item)
    return
  }
  map.fitBounds(
    [
      [bounds.west, bounds.south],
      [bounds.east, bounds.north],
    ],
    {
      duration: prefersReducedMotion() ? 0 : MOVE_MS,
      maxZoom: CLUSTER_ZOOM_LIMIT + 1,
      padding: FIT_PADDING,
    },
  )
}

/** O marcador desliza até a posição nova, em vez de pular — e pula direto com movimento reduzido. */
function glide(marker: Marker, target: [number, number]): void {
  const from = marker.getLngLat()
  if (prefersReducedMotion()) {
    marker.setLngLat(target)
    return
  }
  const startedAt = performance.now()
  const step = (now: number): void => {
    const progress = Math.min((now - startedAt) / MOVE_MS, 1)
    marker.setLngLat([
      from.lng + (target[0] - from.lng) * progress,
      from.lat + (target[1] - from.lat) * progress,
    ])
    if (progress < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
