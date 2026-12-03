/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useRef } from 'react'
import { Map as MapLibreMap, Marker, addProtocol, setWorkerUrl } from 'maplibre-gl'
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
import { mapStatusGlyph } from '@/modules/deliveries/shared/mapStatus.service'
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

type StreetMapProps = Readonly<{
  ariaLabel: string
  className?: string | undefined
  /** O mapa não subiu (sem WebGL, arquivo ausente): o chamador volta à grade (D3). */
  onFailure: () => void
  onSelect?: ((id: string) => void) | undefined
  markers: readonly MapMarker[]
  selectedId: string | null
}>

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

type MarkerEntry = {
  destination: Marker | null
  marker: Marker
  pin: HTMLButtonElement
  /** Chave do desenho já aplicado (status, veículo, contador): só refaz o ícone quando muda. */
  appearance: string | null
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

/** Glifo do status (ou do veículo, em "a caminho") dentro do pino; só o veículo anima. */
function buildPinGlyph(marker: MapMarker): SVGSVGElement {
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

function pinAppearance(marker: MapMarker): string {
  return [marker.status, marker.vehicleCategory ?? '', marker.members?.length ?? 1].join('|')
}

export default function StreetMap({
  ariaLabel,
  className,
  markers,
  onFailure,
  onSelect,
  selectedId,
}: StreetMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const entriesRef = useRef(new globalThis.Map<string, MarkerEntry>())
  const framedKeyRef = useRef('')
  const failureRef = useRef(onFailure)
  const selectRef = useRef(onSelect)
  const theme = useEffectiveColorTheme()
  const themeRef = useRef(theme)
  const appliedThemeRef = useRef(theme)
  themeRef.current = theme
  failureRef.current = onFailure
  selectRef.current = onSelect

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

  /** Marcadores: criados/removidos pelo id, movidos por interpolação quando a posição muda. */
  useEffect(() => {
    const map = mapRef.current
    if (map === null) return
    const entries = entriesRef.current
    const ids = new Set(markers.map((marker) => marker.id))

    for (const [id, entry] of entries) {
      if (ids.has(id)) continue
      entry.marker.remove()
      entry.destination?.remove()
      entries.delete(id)
    }

    for (const item of markers) {
      const target: [number, number] = [item.point.longitude, item.point.latitude]
      const existing = entries.get(item.id)
      if (existing === undefined) {
        const pin = document.createElement('button')
        pin.type = 'button'
        pin.className = 'street-map__pin'
        pin.addEventListener('click', () => selectRef.current?.(item.id))
        const marker = new Marker({ anchor: 'center', element: pin }).setLngLat(target).addTo(map)
        entries.set(item.id, { appearance: null, destination: null, marker, pin })
      } else {
        glide(existing.marker, target)
      }
      const entry = entries.get(item.id)
      if (entry === undefined) continue
      const appearance = pinAppearance(item)
      if (entry.appearance !== appearance) {
        const count = item.members?.length
        entry.pin.replaceChildren(
          buildPinGlyph(item),
          ...(count === undefined ? [] : [buildPinCount(count)]),
        )
        entry.pin.dataset.status = item.status
        entry.pin.classList.toggle('street-map__pin--group', count !== undefined)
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
    const framedKey = `${[...ids].sort().join(',')}|${selectedId ?? ''}`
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
  }, [markers, selectedId])

  return (
    <div
      aria-label={ariaLabel}
      className={`street-map${className === undefined ? '' : ` ${className}`}`}
      ref={containerRef}
      role="group"
    />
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
