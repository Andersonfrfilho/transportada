/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { DeliveriesMap } from '@/components/DeliveriesMap.component'
import type { MapMarker } from './shared/mapBounds.service'
import { MapStatusPin } from '@/components/MapStatusPin.component'
import { isTrackable } from './shared/deliveryStatus.service'
import { useDeliveryRoutes } from './queries/portal.query'
import { buildMapRouteLayer } from './shared/mapRoutes.service'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import {
  automaticScopeLegend,
  MAP_STATUS_LABEL,
  MAP_STATUS_ORDER,
  MAP_ROUTE_LEGEND_NOTE,
  MAP_VEHICLE_LEGEND_NOTE,
  mapMarkerLabel,
  toMapStatus,
} from './shared/mapStatus.service'
import { toPoint } from './shared/mapProjection.service'
import type { Delivery } from '@/modules/shared/portal.types'

/** Com nada na estrada o mapa mostra os destinos do período; acima disso fica ilegível. */
const MAX_DESTINATIONS = 300

type DeliveriesMapSectionProps = Readonly<{
  /** Para a rota numerada (spec 354 RF-B4); sem ela o mapa mostra só os pinos das notas. */
  client: PortalClient
  deliveries: readonly Delivery[]
  /** Nome do filtro da lista quando há um ativo ("A caminho", "Entregues"…): o mapa mostra só essas notas. */
  filterLabel?: string | null
  /** Hora de referência de "atrasada"; sem ela vale a do momento da renderização. */
  now?: Date
  /** Chave de acesso da nota selecionada na lista (ou `null`). Clicar no marcador chama `onSelect`. */
  selectedKey: string | null
  onSelect: (accessKey: string) => void
}>

/** Posição do último evento da viagem (saída, chegada, entrega…), senão o endereço de entrega. */
function toMarker(delivery: Delivery, selectedKey: string | null, now: Date): MapMarker | null {
  const event = delivery.lastEvent === null ? null : toPoint(delivery.lastEvent)
  const destination = delivery.destinationPoint === null ? null : toPoint(delivery.destinationPoint)
  const status = toMapStatus(delivery, now)
  const label = mapMarkerLabel(delivery, status)

  if (isTrackable(delivery) && event !== null) {
    return {
      destination: delivery.accessKey === selectedKey ? destination : null,
      id: delivery.accessKey,
      kind: 'position',
      label,
      point: event,
      status,
      vehicleCategory: delivery.vehicleCategory,
    }
  }
  if (destination === null) return null

  return {
    destination: null,
    id: delivery.accessKey,
    kind: 'destination',
    label,
    point: destination,
    status,
    vehicleCategory: delivery.vehicleCategory,
  }
}

/**
 * Mapa geral: as notas **a caminho** na posição do último evento registrado pela viagem (saída,
 * chegada, entrega, ocorrência) — decisão do dono em 03/12/2026, sem depender do rastro ao vivo.
 * Nota a caminho sem evento com coordenada aparece no endereço de entrega. Sem nada na estrada, o
 * mapa mostra os destinos das notas do período: ele nunca some.
 */
export function DeliveriesMapSection({
  client,
  deliveries,
  filterLabel = null,
  now,
  onSelect,
  selectedKey,
}: DeliveriesMapSectionProps) {
  const inTransit = useMemo(() => deliveries.filter(isTrackable), [deliveries])
  const isFiltered = filterLabel !== null
  const showingTransit = !isFiltered && inTransit.length > 0
  const markers = useMemo<MapMarker[]>(() => {
    const reference = now ?? new Date()
    const source = showingTransit ? inTransit : deliveries.slice(0, MAX_DESTINATIONS)
    return source.flatMap((delivery) => {
      const marker = toMarker(delivery, selectedKey, reference)
      return marker === null ? [] : [marker]
    })
  }, [deliveries, inTransit, now, selectedKey, showingTransit])

  const routes = useDeliveryRoutes(client)
  const routeLayer = useMemo(() => {
    if (isFiltered || routes.data === undefined || routes.data.length === 0) return null
    const markersByKey = new Map(
      deliveries.flatMap((delivery) => {
        const marker = toMarker(delivery, null, now ?? new Date())
        return marker === null ? [] : [[delivery.accessKey, marker] as const]
      }),
    )
    return buildMapRouteLayer({ markersByKey, routes: routes.data })
  }, [deliveries, isFiltered, now, routes.data])
  const displayMarkers = useMemo<MapMarker[]>(
    () =>
      routeLayer === null
        ? markers
        : [
            ...markers.filter((marker) => !routeLayer.coveredKeys.has(marker.id)),
            ...routeLayer.markers,
          ],
    [markers, routeLayer],
  )

  const withPosition = markers.filter((marker) => marker.kind === 'position').length
  const title = isFiltered
    ? `${filterLabel} no mapa`
    : showingTransit
      ? 'A caminho agora'
      : 'Destinos do período'
  const count = isFiltered
    ? `${markers.length} de ${deliveries.length} notas no mapa`
    : showingTransit
      ? `${inTransit.length} a caminho · ${withPosition} com posição registrada`
      : `${markers.length} destinos no mapa`
  const caption =
    showingTransit || isFiltered
      ? 'Cada pino é onde a viagem registrou o último evento, ou o endereço de entrega quando ainda não há posição. Clique para abrir a nota.'
      : 'Nenhuma nota na estrada agora; cada ponto é o endereço de entrega de uma nota do período. Clique para abrir a nota.'
  const scopeLegend = automaticScopeLegend({ isFiltered, showingTransit })
  const countByStatus = MAP_STATUS_ORDER.map((status) => ({
    count: markers.filter((marker) => marker.status === status).length,
    status,
  }))

  return (
    <section aria-label="Mapa das entregas" className="panel map-panel">
      <div className="map-panel__head">
        <h2 className="panel__title">{title}</h2>
        <span className="map-panel__count">{count}</span>
      </div>
      {scopeLegend !== null && <p className="map-panel__legend">{scopeLegend}</p>}
      {markers.length === 0 ? (
        <p className="map-panel__empty">
          As notas do período ainda não têm endereço localizado no mapa.
        </p>
      ) : (
        <DeliveriesMap
          ariaLabel={`Mapa com ${markers.length} nota(s)`}
          caption={caption}
          markers={displayMarkers}
          onSelect={onSelect}
          overview
          routeLines={routeLayer?.lines ?? []}
          selectedId={selectedKey}
        />
      )}
      {markers.length > 0 && (
        <>
          <ul aria-label="Legenda do mapa" className="map-status-legend">
            {countByStatus.map(({ count, status }) => (
              <li className="map-status-legend__item" key={status}>
                <MapStatusPin status={status} />
                <span>{MAP_STATUS_LABEL[status]}</span>
                <strong>{count}</strong>
              </li>
            ))}
          </ul>
          <p className="map-legend">{MAP_VEHICLE_LEGEND_NOTE}</p>
          {routeLayer !== null && <p className="map-legend">{MAP_ROUTE_LEGEND_NOTE}</p>}
        </>
      )}
    </section>
  )
}
