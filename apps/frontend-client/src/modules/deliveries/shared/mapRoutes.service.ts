/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { DeliveryRoute, DeliveryRouteStop } from '@/modules/shared/portal.types'
import type { MapMarker } from './mapBounds.service'
import { MARKER_GROUP_PREFIX, mostUrgentStatus } from './mapMarkerGroups.service'
import { toPoint, type Point } from './mapProjection.service'
import type { MapStatus } from './mapStatus.service'

export type MapRouteLayer = Readonly<{
  /** Chaves das notas que viraram parada numerada: o mapa não as desenha duas vezes. */
  coveredKeys: ReadonlySet<string>
  /** Linha reta entre as paradas do próprio contratante, na ordem relativa — nunca a rota otimizada. */
  lines: readonly (readonly Point[])[]
  markers: readonly MapMarker[]
}>

type BuildRouteLayerParams = Readonly<{
  markersByKey: ReadonlyMap<string, MapMarker>
  routes: readonly DeliveryRoute[]
}>

function stopStatus(stop: DeliveryRouteStop, notes: readonly MapMarker[]): MapStatus {
  if (stop.state === 'delivered') return 'delivered'
  if (stop.state === 'returned') return 'returned'
  const open = notes.filter((note) => note.status !== 'delivered' && note.status !== 'returned')

  return open.length === 0 ? 'transit' : mostUrgentStatus(open)
}

function buildStopMarker(input: {
  readonly notes: readonly MapMarker[]
  readonly routeIndex: number
  readonly stop: DeliveryRouteStop
  readonly point: Point
  readonly vehicleCategory: string
}): MapMarker {
  const { notes, point, routeIndex, stop, vehicleCategory } = input
  const [single] = notes
  const base = {
    destination: null,
    isNextStop: stop.isNext,
    kind: 'position' as const,
    point,
    routeOrder: stop.order,
    status: stopStatus(stop, notes),
    vehicleCategory,
  }
  if (notes.length === 1 && single !== undefined) {
    return { ...base, id: single.id, label: `Parada ${stop.order} · ${single.label}` }
  }

  return {
    ...base,
    id: `${MARKER_GROUP_PREFIX}route-${routeIndex}-${stop.order}`,
    label: `Parada ${stop.order} · ${stop.accessKeys.length} nota(s)`,
    ...(notes.length === 0 ? {} : { members: notes }),
  }
}

/**
 * Spec 354 RF-B4. Tudo sai só do que a API mandou para ESTE contratante: pino numerado 1..n pela ordem relativa
 * entre as paradas dele, linha reta ligando-as e o veículo sobre a próxima parada (o portal não recebe a posição ao
 * vivo da viagem na lista; a posição atual só existe por nota e com consentimento, e não entra aqui).
 */
export function buildMapRouteLayer({ markersByKey, routes }: BuildRouteLayerParams): MapRouteLayer {
  const coveredKeys = new Set<string>()
  const markers: MapMarker[] = []
  const lines: Point[][] = []

  routes.forEach((route, routeIndex) => {
    const line: Point[] = []
    for (const stop of route.stops) {
      const point = toPoint(stop)
      if (point === null) continue
      line.push(point)
      const notes = stop.accessKeys.flatMap((key) => {
        const note = markersByKey.get(key)
        coveredKeys.add(key)

        return note === undefined ? [] : [note]
      })
      markers.push(
        buildStopMarker({
          notes,
          point,
          routeIndex,
          stop,
          vehicleCategory: route.vehicleCategory,
        }),
      )
    }
    if (line.length > 1) lines.push(line)
  })

  return { coveredKeys, lines, markers }
}
