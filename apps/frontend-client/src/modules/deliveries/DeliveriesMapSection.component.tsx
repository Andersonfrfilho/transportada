/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'

import { DeliveriesMap } from '@/components/DeliveriesMap.component'
import { useDeliveryEvents } from './queries/portal.query'
import type { MapMarker } from './shared/mapBounds.service'
import { isTrackable, toDeliveryView } from './shared/deliveryStatus.service'
import { toPoint } from './shared/mapProjection.service'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type { Delivery } from '@/modules/shared/portal.types'

const LOCATION_REFRESH_MS = 60_000

type DeliveriesMapSectionProps = Readonly<{
  client: PortalClient
  deliveries: readonly Delivery[]
  /** Chave de acesso da nota selecionada na lista (ou `null`). Clicar no marcador chama `onSelect`. */
  selectedKey: string | null
  onSelect: (accessKey: string) => void
}>

/**
 * Mapa geral (spec 348 D13/RF1): todas as cargas **a caminho**, uma posição por nota. Nota sem
 * posição (motorista sem consentimento, rastro ainda vazio) fica fora do mapa e segue na lista —
 * nada é dito sobre o porquê. A posição se atualiza de minuto em minuto, como no cartão.
 *
 * Componente isolado de propósito: a lista (T2b) o encaixa com uma linha e só trocam `selectedKey` e
 * `onSelect` — o mapa não conhece filtro, ordenação nem paginação.
 */
export function DeliveriesMapSection({
  client,
  deliveries,
  onSelect,
  selectedKey,
}: DeliveriesMapSectionProps) {
  const inTransit = useMemo(() => deliveries.filter(isTrackable), [deliveries])
  const locations = useQueries({
    queries: inTransit.map((delivery) => ({
      queryFn: () => client.readLocation(delivery.accessKey),
      queryKey: ['client', 'delivery-location', delivery.accessKey],
      refetchInterval: LOCATION_REFRESH_MS,
    })),
  })
  const selected = inTransit.some((delivery) => delivery.accessKey === selectedKey)
    ? selectedKey
    : null
  const events = useDeliveryEvents(client, {
    accessKey: selected ?? '',
    enabled: selected !== null,
  })
  const destination =
    events.data?.destination === null || events.data?.destination === undefined
      ? null
      : toPoint(events.data.destination)

  const locationData = locations.map((query) => query.data)
  const markers = useMemo<MapMarker[]>(
    () =>
      inTransit.flatMap((delivery, index) => {
        const location = locationData[index]
        const point = location == null ? null : toPoint(location)
        if (point === null) return []
        return [
          {
            destination: delivery.accessKey === selected ? destination : null,
            id: delivery.accessKey,
            label: `Nota ${delivery.number}/${delivery.series} · ${toDeliveryView(delivery).label}`,
            point,
          },
        ]
      }),
    // `locationData` muda de identidade a cada render; a chave abaixo é o que de fato varia.
    [
      inTransit,
      JSON.stringify(locationData),
      selected,
      destination?.latitude,
      destination?.longitude,
    ],
  )

  if (inTransit.length === 0) {
    return (
      <section aria-label="Mapa das entregas a caminho" className="panel map-panel">
        <h2 className="panel__title">A caminho agora</h2>
        <p className="map-panel__empty">Nenhuma nota na estrada neste momento.</p>
      </section>
    )
  }

  const withoutPosition = inTransit.length - markers.length
  return (
    <section aria-label="Mapa das entregas a caminho" className="panel map-panel">
      <div className="map-panel__head">
        <h2 className="panel__title">A caminho agora</h2>
        <span className="map-panel__count">
          {markers.length} de {inTransit.length} com posição ao vivo
        </span>
      </div>
      {markers.length === 0 ? (
        <p className="map-panel__empty">
          As notas a caminho ainda não enviaram posição. O ponto aparece aqui quando o motorista
          compartilha a localização durante a viagem.
        </p>
      ) : (
        <DeliveriesMap
          ariaLabel={`Mapa com ${markers.length} entrega(s) a caminho`}
          caption="Cada ponto é uma nota a caminho; toque num ponto para ver a nota."
          markers={markers}
          onSelect={onSelect}
          overview
          selectedId={selected}
        />
      )}
      {withoutPosition > 0 && (
        <ul className="map-panel__list">
          {inTransit
            .filter((delivery) => !markers.some((marker) => marker.id === delivery.accessKey))
            .slice(0, 8)
            .map((delivery) => (
              <li key={delivery.accessKey}>
                <button onClick={() => onSelect(delivery.accessKey)} type="button">
                  <span>
                    Nota {delivery.number}/{delivery.series}
                  </span>
                  <span className="map-panel__place">
                    {[delivery.destinationCity, delivery.destinationState]
                      .filter((part) => part !== null && part !== '')
                      .join('/') || 'Destino não informado'}
                  </span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </section>
  )
}
