/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { MapMarker } from './mapBounds.service'
import type { MapStatus } from './mapStatus.service'

export const MARKER_GROUP_PREFIX = 'group:'

/** Três casas decimais são ~110 m: pinos nessa distância se tapam no zoom da cidade. */
const GROUP_COORDINATE_FACTOR = 1000

/** O pino do grupo mostra a situação que mais pede atenção entre as notas do ponto. */
const STATUS_ATTENTION: readonly MapStatus[] = [
  'late',
  'returned',
  'transit',
  'loading',
  'separated',
  'received',
  'delivered',
]

export function isMarkerGroupId(id: string): boolean {
  return id.startsWith(MARKER_GROUP_PREFIX)
}

function coordinateKey(marker: MapMarker): string {
  const latitude = Math.round(marker.point.latitude * GROUP_COORDINATE_FACTOR)
  const longitude = Math.round(marker.point.longitude * GROUP_COORDINATE_FACTOR)

  return `${latitude}:${longitude}`
}

export function mostUrgentStatus(markers: readonly MapMarker[]): MapStatus {
  const present = new Set(markers.map((marker) => marker.status))

  return STATUS_ATTENTION.find((status) => present.has(status)) ?? 'received'
}

type GroupMarkersParams = Readonly<{
  markers: readonly MapMarker[]
  /** A nota selecionada fica solta no mapa: a pessoa acabou de escolhê-la e precisa vê-la. */
  selectedId: string | null
}>

/**
 * Pinos na mesma coordenada (ou a ~100 m) viram um pino com contador que abre a lista das notas do
 * ponto — com cinco pinos empilhados só o de cima era clicável (defeito medido em 03/12/2026).
 */
export function groupMarkers({ markers, selectedId }: GroupMarkersParams): MapMarker[] {
  const buckets = new Map<string, MapMarker[]>()
  for (const marker of markers) {
    /** A parada numerada da rota já é uma por parada: agrupá-la apagaria o número. */
    const isFixed = marker.id === selectedId || marker.routeOrder !== undefined
    const key = isFixed ? `fixed:${marker.id}` : coordinateKey(marker)
    buckets.set(key, [...(buckets.get(key) ?? []), marker])
  }

  return [...buckets.entries()].map(([key, members]) => {
    const [first] = members
    if (first === undefined || members.length === 1) return first as MapMarker
    const status = mostUrgentStatus(members)
    const vehicle = members.find((member) => member.vehicleCategory !== undefined)

    return {
      destination: null,
      id: `${MARKER_GROUP_PREFIX}${key}`,
      kind: first.kind ?? 'position',
      label: `${members.length} notas neste ponto`,
      members,
      point: first.point,
      status,
      ...(vehicle?.vehicleCategory === undefined
        ? {}
        : { vehicleCategory: vehicle.vehicleCategory }),
    }
  })
}
