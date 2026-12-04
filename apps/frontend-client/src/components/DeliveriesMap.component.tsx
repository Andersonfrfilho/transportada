/* Copyright (c) 2026 Ada Technology. MIT License. */
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react'

import '@/styles/streetMap.css'

import { Button } from '@/components/ui/button'

import {
  computeBounds,
  framedPoints,
  projectToBounds,
  type MapMarker,
} from '@/modules/deliveries/shared/mapBounds.service'
import { groupMarkers, isMarkerGroupId } from '@/modules/deliveries/shared/mapMarkerGroups.service'
import { mapStatusGlyph } from '@/modules/deliveries/shared/mapStatus.service'
import { MAP_VIEWBOX_SIZE, type Point } from '@/modules/deliveries/shared/mapProjection.service'
import { MAP_TILES_URL } from '@/modules/deliveries/shared/streetMapConfig.service'

/** MapLibre pesa ~800 KB: sai do bundle da tela e só baixa quando há carga a mostrar (spec 348 T2). */
const StreetMap = lazy(() => import('./StreetMap.component'))

const GRID_STEPS = 4
/** Lado do glifo dentro do círculo da grade, em unidades do viewBox. */
const GLYPH_SIZE = 6
const PIN_RADIUS = 5

type DeliveriesMapProps = Readonly<{
  ariaLabel: string
  /** Legenda sob o mapa de ruas (a grade de fallback traz a sua). */
  caption?: ReactNode
  /** Substitui a grade padrão quando o mapa de ruas não está disponível (cartão de uma nota só). */
  fallback?: ReactNode
  markers: readonly MapMarker[]
  onSelect?: ((id: string) => void) | undefined
  overview?: boolean
  /** Linhas retas entre as paradas do próprio contratante (rota numerada, spec 354 RF-B4). */
  routeLines?: readonly (readonly Point[])[]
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
  routeLines = [],
  selectedId,
}: DeliveriesMapProps) {
  const [failed, setFailed] = useState(false)
  const [openGroup, setOpenGroup] = useState<MapMarker | null>(null)
  /** Só a grade agrupa por coordenada; o mapa de ruas agrupa por distância na tela, a cada zoom. */
  const groupedMarkers = useMemo(() => groupMarkers({ markers, selectedId }), [markers, selectedId])
  if (markers.length === 0) return null

  function handleSelect(id: string): void {
    if (isMarkerGroupId(id)) {
      const group = groupedMarkers.find((marker) => marker.id === id)
      setOpenGroup((current) => (current?.id === id || group === undefined ? null : group))
      return
    }
    setOpenGroup(null)
    onSelect?.(id)
  }

  function handleGroupOpen(group: MapMarker): void {
    setOpenGroup((current) => (current?.id === group.id ? null : group))
  }

  const groupList =
    openGroup?.members === undefined ? null : (
      <MarkerGroupList
        members={openGroup.members}
        onClose={() => setOpenGroup(null)}
        title={openGroup.label}
        onSelect={handleSelect}
      />
    )

  if (MAP_TILES_URL === null || failed) {
    return (
      fallback ?? (
        <>
          <GridMap
            ariaLabel={ariaLabel}
            markers={groupedMarkers}
            overview={overview}
            onSelect={handleSelect}
            routeLines={routeLines}
            selectedId={selectedId}
          />
          {groupList}
        </>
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
          routeLines={routeLines}
          onFailure={() => setFailed(true)}
          onGroupOpen={handleGroupOpen}
          onSelect={handleSelect}
          selectedId={selectedId}
        />
      </Suspense>
      {groupList}
      {caption !== undefined && <p className="map-legend">{caption}</p>}
    </div>
  )
}

type MarkerGroupListProps = Readonly<{
  members: readonly MapMarker[]
  onClose: () => void
  onSelect: (id: string) => void
  title: string
}>

/** Lista das notas de um ponto com vários pinos: cada linha abre a nota, como o pino solto abriria. */
function MarkerGroupList({ members, onClose, onSelect, title }: MarkerGroupListProps) {
  return (
    <section aria-label="Notas neste ponto" className="map-group-list">
      <div className="map-group-list__head">
        <strong>{title}</strong>
        <Button onClick={onClose} size="sm" type="button" variant="ghost">
          Fechar
        </Button>
      </div>
      <ul className="map-group-list__items">
        {members.map((member) => (
          <li key={member.id}>
            <Button
              className="map-group-list__item"
              onClick={() => onSelect(member.id)}
              type="button"
              variant="secondary"
            >
              {member.label}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

type GridMapProps = Readonly<{
  ariaLabel: string
  markers: readonly MapMarker[]
  onSelect: ((id: string) => void) | undefined
  overview: boolean
  routeLines: readonly (readonly Point[])[]
  selectedId: string | null
}>

/** A grade de antes, agora para várias cargas: a janela se ajusta aos pontos. Marcadores clicáveis. */
function GridMap({ ariaLabel, markers, onSelect, overview, routeLines, selectedId }: GridMapProps) {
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
        {routeLines.map((line) => (
          <polyline
            fill="none"
            key={line.map((point) => `${point.latitude},${point.longitude}`).join('|')}
            points={line
              .map((point) => {
                const projected = projectToBounds({ bounds, point })
                return `${projected.x},${projected.y}`
              })
              .join(' ')}
            stroke="var(--map-status-transit)"
            strokeLinejoin="round"
            strokeWidth={0.9}
          />
        ))}
        {markers.map((marker) => {
          const position = projectToBounds({ bounds, point: marker.point })
          const target =
            marker.id === selectedId && marker.destination !== null
              ? projectToBounds({ bounds, point: marker.destination })
              : null
          const isSelected = marker.id === selectedId
          const glyphScale = GLYPH_SIZE / 24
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
              <g
                aria-label={marker.label}
                aria-pressed={isSelected}
                onClick={() => onSelect?.(marker.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') onSelect?.(marker.id)
                }}
                opacity={marker.kind === 'destination' ? 0.8 : 1}
                role="button"
                style={{ cursor: onSelect === undefined ? 'default' : 'pointer' }}
                tabIndex={0}
              >
                <title>{marker.label}</title>
                <circle
                  cx={position.x}
                  cy={position.y}
                  fill={`var(--map-status-${marker.status})`}
                  r={isSelected ? PIN_RADIUS + 1 : PIN_RADIUS}
                  stroke={isSelected ? 'var(--color-fog)' : 'var(--color-graphite)'}
                  strokeWidth={isSelected ? 1 : 0.6}
                />
                <g
                  fill="none"
                  stroke="var(--color-ink-on-accent)"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.2}
                  transform={`translate(${position.x - GLYPH_SIZE / 2} ${position.y - GLYPH_SIZE / 2}) scale(${glyphScale})`}
                >
                  {mapStatusGlyph(marker).map((path) => (
                    <path d={path} key={path} />
                  ))}
                </g>
                {marker.routeOrder !== undefined && (
                  <text
                    fill="var(--color-fog)"
                    fontSize={4.4}
                    fontWeight={700}
                    textAnchor="middle"
                    x={position.x + PIN_RADIUS}
                    y={position.y + PIN_RADIUS + 1.2}
                  >
                    {marker.routeOrder}
                  </text>
                )}
                {marker.members !== undefined && (
                  <text
                    fill="var(--color-fog)"
                    fontSize={3.4}
                    fontWeight={700}
                    textAnchor="middle"
                    x={position.x + PIN_RADIUS}
                    y={position.y - PIN_RADIUS + 1}
                  >
                    {marker.members.length}
                  </text>
                )}
              </g>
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
