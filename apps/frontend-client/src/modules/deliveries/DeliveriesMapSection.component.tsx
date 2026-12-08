/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { DeliveriesMap } from '@/components/DeliveriesMap.component'
import type { MapMarker } from './shared/mapBounds.service'
import { MapStatusPin } from '@/components/MapStatusPin.component'
import { isTrackable, toDeliveryView } from './shared/deliveryStatus.service'
import { isLeavingDepot, toDeliveryMarker } from './shared/deliveryMapMarker.service'
import { useDeliveryRoutes, useDepotPoint } from './queries/portal.query'
import { buildMapRouteLayer } from './shared/mapRoutes.service'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import {
  automaticScopeLegend,
  MAP_STATUS_LABEL,
  MAP_STATUS_ORDER,
  MAP_ROUTE_LEGEND_NOTE,
  MAP_VEHICLE_LABEL,
  MAP_VEHICLE_LEGEND_NOTE,
  MAP_VEHICLE_ORDER,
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

/**
 * Mapa geral (decisão do dono, 03/12/2026): nota ainda não despachada fica no barracão; a caminho,
 * no último evento com coordenada que o motorista lançou, ou saindo do barracão enquanto não há
 * nenhum; entregue ou devolvida, no endereço de entrega. A visão automática mostra as notas em
 * andamento (no barracão e na estrada) quando alguma está a caminho; sem nada na estrada, os
 * pontos do período. Sem barracão geocodificado, a nota que dependia dele fica fora — e o contador
 * diz quantas.
 */
export function DeliveriesMapSection({
  client,
  deliveries,
  filterLabel = null,
  now,
  onSelect,
  selectedKey,
}: DeliveriesMapSectionProps) {
  const depotQuery = useDepotPoint(client)
  const depot = useMemo(
    () =>
      depotQuery.data === undefined || depotQuery.data === null ? null : toPoint(depotQuery.data),
    [depotQuery.data],
  )
  const inTransit = useMemo(() => deliveries.filter(isTrackable), [deliveries])
  const inProgress = useMemo(
    () =>
      deliveries.filter((delivery) => {
        const { stage } = toDeliveryView(delivery)
        return stage !== 'delivered' && stage !== 'returned'
      }),
    [deliveries],
  )
  const isFiltered = filterLabel !== null
  const showingTransit = !isFiltered && inTransit.length > 0
  const sourceDeliveries = useMemo(
    () => (showingTransit ? inProgress : deliveries.slice(0, MAX_DESTINATIONS)),
    [deliveries, inProgress, showingTransit],
  )
  const markers = useMemo<MapMarker[]>(() => {
    const reference = now ?? new Date()
    return sourceDeliveries.flatMap((delivery) => {
      const marker = toDeliveryMarker({ delivery, depot, now: reference, selectedKey })
      return marker === null ? [] : [marker]
    })
  }, [depot, now, selectedKey, sourceDeliveries])

  const routes = useDeliveryRoutes(client)
  const routeLayer = useMemo(() => {
    if (isFiltered || routes.data === undefined || routes.data.length === 0) return null
    const markersByKey = new Map(
      deliveries.flatMap((delivery) => {
        const marker = toDeliveryMarker({
          delivery,
          depot,
          now: now ?? new Date(),
          selectedKey: null,
        })
        return marker === null ? [] : [[delivery.accessKey, marker] as const]
      }),
    )
    return buildMapRouteLayer({ markersByKey, routes: routes.data })
  }, [deliveries, depot, isFiltered, now, routes.data])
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

  const leavingDepot = inTransit.filter(isLeavingDepot).length
  const waitingAtDepot = inProgress.length - inTransit.length
  const outOfMap = depot === null ? leavingDepot + waitingAtDepot : 0
  const title = isFiltered
    ? `${filterLabel} no mapa`
    : showingTransit
      ? 'Em andamento agora'
      : 'Destinos do período'
  const count = isFiltered
    ? `${markers.length} de ${deliveries.length} notas no mapa`
    : showingTransit
      ? [
          `${inTransit.length} a caminho`,
          `${inTransit.length - leavingDepot} com posição do motorista`,
          `${leavingDepot} saindo do barracão`,
          `${waitingAtDepot} no barracão`,
          ...(outOfMap > 0 ? [`${outOfMap} fora do mapa (barracão sem endereço localizado)`] : []),
        ].join(' · ')
      : `${markers.length} pontos no mapa`
  const caption =
    showingTransit || isFiltered
      ? 'Antes de sair, a nota fica no barracão. Depois, o pino segue o último evento que o motorista registrou; sem nenhum ainda, ela aparece saindo do barracão. Clique para abrir a nota.'
      : 'Nenhuma nota na estrada agora; antes de sair a nota fica no barracão e, entregue, no endereço de entrega. Clique para abrir a nota.'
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
          {deliveries.length > 0
            ? 'As notas do período ainda não têm endereço localizado no mapa.'
            : isFiltered
              ? `Nenhuma nota para mostrar no mapa com o filtro “${filterLabel}”.`
              : 'Nenhuma nota do período para mostrar no mapa.'}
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
          <ul aria-label="Legenda dos veículos" className="map-status-legend">
            {MAP_VEHICLE_ORDER.map((category) => (
              <li className="map-status-legend__item" key={category}>
                <MapStatusPin status="transit" vehicleCategory={category} />
                <span>{MAP_VEHICLE_LABEL[category]}</span>
              </li>
            ))}
          </ul>
          {routeLayer !== null && <p className="map-legend">{MAP_ROUTE_LEGEND_NOTE}</p>}
        </>
      )}
    </section>
  )
}
