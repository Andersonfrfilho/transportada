/* Copyright (c) 2026 Ada Technology. MIT License. */
import { lazy, Suspense, useState, type ReactNode } from 'react'

import '@/styles/streetMap.css'

import {
  computeBounds,
  framedPoints,
  projectToBounds,
  type MapMarker,
} from '@/modules/deliveries/shared/mapBounds.service'
import { MAP_VIEWBOX_SIZE } from '@/modules/deliveries/shared/mapProjection.service'
import { MAP_TILES_URL } from '@/modules/deliveries/shared/streetMapConfig.service'

/** MapLibre pesa ~800 KB: sai do bundle da tela e só baixa quando há carga a mostrar (spec 348 T2). */
const StreetMap = lazy(() => import('./StreetMap.component'))

const GRID_STEPS = 4

type DeliveriesMapProps = Readonly<{
  ariaLabel: string
  /** Legenda sob o mapa de ruas (a grade de fallback traz a sua). */
  caption?: ReactNode
  /** Substitui a grade padrão quando o mapa de ruas não está disponível (cartão de uma nota só). */
  fallback?: ReactNode
  markers: readonly MapMarker[]
  onSelect?: ((id: string) => void) | undefined
  overview?: boolean
  selectedId: string | null
}>

/**
 * Mapa de ruas do portal (spec 348 D1/D2/D3). Mostra só marcadores — sem endereço escrito, sem
 * motorista —, e **cai na grade desenhada por nós** quando a variável do mapa não existe, o arquivo
 * não carrega ou o navegador não tem WebGL: nunca tela em branco.
 */
export function DeliveriesMap({
  ariaLabel,
  caption,
  fallback,
  markers,
  onSelect,
  overview = false,
  selectedId,
}: DeliveriesMapProps) {
  const [failed, setFailed] = useState(false)
  if (markers.length === 0) return null

  if (MAP_TILES_URL === null || failed) {
    return (
      fallback ?? (
        <GridMap
          ariaLabel={ariaLabel}
          markers={markers}
          overview={overview}
          onSelect={onSelect}
          selectedId={selectedId}
        />
      )
    )
  }

  return (
    <div>
      <Suspense
        fallback={<div className={`street-map${overview ? ' street-map--overview' : ''}`} />}
      >
        <StreetMap
          ariaLabel={ariaLabel}
          className={overview ? 'street-map--overview' : undefined}
          markers={markers}
          onFailure={() => setFailed(true)}
          onSelect={onSelect}
          selectedId={selectedId}
        />
      </Suspense>
      {caption !== undefined && <p className="map-legend">{caption}</p>}
    </div>
  )
}

type GridMapProps = Readonly<{
  ariaLabel: string
  markers: readonly MapMarker[]
  onSelect: ((id: string) => void) | undefined
  overview: boolean
  selectedId: string | null
}>

/** A grade de antes, agora para várias cargas: a janela se ajusta aos pontos. Marcadores clicáveis. */
function GridMap({ ariaLabel, markers, onSelect, overview, selectedId }: GridMapProps) {
  const bounds = computeBounds(framedPoints(markers, selectedId))
  if (bounds === null) return null
  const gridStep = MAP_VIEWBOX_SIZE / GRID_STEPS

  return (
    <figure className={overview ? undefined : 'panel'} style={{ margin: 0 }}>
      <svg
        aria-label={ariaLabel}
        className={overview ? 'map map--overview' : 'map'}
        role="group"
        viewBox={`0 0 ${MAP_VIEWBOX_SIZE} ${MAP_VIEWBOX_SIZE}`}
      >
        {Array.from({ length: GRID_STEPS - 1 }, (_, index) => (index + 1) * gridStep).map(
          (offset) => (
            <g key={offset} opacity={0.25} stroke="currentColor" strokeWidth={0.3}>
              <line x1={0} x2={MAP_VIEWBOX_SIZE} y1={offset} y2={offset} />
              <line x1={offset} x2={offset} y1={0} y2={MAP_VIEWBOX_SIZE} />
            </g>
          ),
        )}
        {markers.map((marker) => {
          const position = projectToBounds({ bounds, point: marker.point })
          const target =
            marker.id === selectedId && marker.destination !== null
              ? projectToBounds({ bounds, point: marker.destination })
              : null
          const isSelected = marker.id === selectedId
          return (
            <g key={marker.id}>
              {target !== null && (
                <rect
                  fill="var(--color-ready)"
                  height={5}
                  width={5}
                  x={target.x - 2.5}
                  y={target.y - 2.5}
                >
                  <title>Destino</title>
                </rect>
              )}
              <circle
                aria-label={marker.label}
                opacity={marker.kind === 'destination' ? 0.55 : 1}
                aria-pressed={isSelected}
                cx={position.x}
                cy={position.y}
                fill={isSelected ? 'var(--color-fog)' : 'var(--color-copper)'}
                onClick={() => onSelect?.(marker.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') onSelect?.(marker.id)
                }}
                r={isSelected ? 3.5 : 3}
                role="button"
                stroke="var(--color-copper)"
                strokeWidth={isSelected ? 1 : 0}
                style={{ cursor: onSelect === undefined ? 'default' : 'pointer' }}
                tabIndex={0}
              />
            </g>
          )
        })}
      </svg>
      <figcaption className="panel__label">
        Mapa simplificado: o mapa de ruas não está disponível agora.
      </figcaption>
    </figure>
  )
}
