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

  if (markers.length === 0) return null

  return (
    <section aria-label="Mapa das entregas a caminho" className="panel">
      <h2 className="panel__label">A caminho agora · {markers.length}</h2>
      <DeliveriesMap
        ariaLabel={`Mapa com ${markers.length} entrega(s) a caminho`}
        caption="Cada ponto é uma nota a caminho; toque num ponto para ver a nota."
        markers={markers}
        onSelect={onSelect}
        overview
        selectedId={selected}
      />
    </section>
  )
}
