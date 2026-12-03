/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { MapMarker } from './mapBounds.service'
import { MARKER_GROUP_PREFIX, mostUrgentStatus } from './mapMarkerGroups.service'

/** Diâmetro do pino em px (`streetMap.css`: 2.25rem no desktop, 2.75rem no celular e em tela de toque). */
export const PIN_SIZE_PIXELS = { compact: 44, regular: 36 } as const
/** Folga mínima entre dois pinos vizinhos: pino mais folga é o raio de agrupamento. */
export const CLUSTER_GAP_PIXELS = 8
export const PIXEL_CLUSTER_PREFIX = `${MARKER_GROUP_PREFIX}px:`

export function clusterRadiusPixels(isCompact: boolean): number {
  return (isCompact ? PIN_SIZE_PIXELS.compact : PIN_SIZE_PIXELS.regular) + CLUSTER_GAP_PIXELS
}

export type ProjectedMarker = Readonly<{ marker: MapMarker; x: number; y: number }>

type ClusterParams = Readonly<{
  items: readonly ProjectedMarker[]
  radius: number
  selectedId: string | null
}>

/**
 * A nota selecionada e a parada numerada da rota ficam soltas (some o número ou a seleção se forem
 * agrupadas). Por isso um pino comum a menos de `radius` de um deles ainda pode tocá-lo.
 */
function isFixed(marker: MapMarker, selectedId: string | null): boolean {
  return marker.id === selectedId || marker.routeOrder !== undefined
}

function buildCluster(seed: MapMarker, absorbed: readonly MapMarker[]): MapMarker {
  const members = [seed, ...absorbed].flatMap((marker) => marker.members ?? [marker])
  const vehicle = members.find((member) => member.vehicleCategory !== undefined)

  return {
    destination: null,
    id: `${PIXEL_CLUSTER_PREFIX}${seed.id}`,
    kind: seed.kind ?? 'position',
    label: `${members.length} notas nesta região`,
    members,
    point: seed.point,
    status: mostUrgentStatus(members),
    ...(vehicle?.vehicleCategory === undefined ? {} : { vehicleCategory: vehicle.vehicleCategory }),
  }
}

/**
 * Agrupa por distância na tela, no zoom atual. O pino comum fica na posição da semente, e uma
 * semente nunca é absorvida por outra: dois pinos comuns do resultado ficam a mais de `radius`.
 */
export function clusterMarkersByScreenDistance({
  items,
  radius,
  selectedId,
}: ClusterParams): MapMarker[] {
  const fixed = items.filter(({ marker }) => isFixed(marker, selectedId))
  const loose = items
    .filter(({ marker }) => !isFixed(marker, selectedId))
    .sort((left, right) => left.marker.id.localeCompare(right.marker.id))
  const taken = new Set<string>()
  const clusters: MapMarker[] = []

  for (const seed of loose) {
    if (taken.has(seed.marker.id)) continue
    const absorbed = loose.filter(
      (other) =>
        other !== seed &&
        !taken.has(other.marker.id) &&
        Math.hypot(other.x - seed.x, other.y - seed.y) <= radius,
    )
    for (const other of absorbed) taken.add(other.marker.id)
    clusters.push(
      absorbed.length === 0
        ? seed.marker
        : buildCluster(
            seed.marker,
            absorbed.map(({ marker }) => marker),
          ),
    )
  }

  return [...fixed.map(({ marker }) => marker), ...clusters]
}

export function isPixelCluster(marker: MapMarker): boolean {
  return marker.id.startsWith(PIXEL_CLUSTER_PREFIX)
}
