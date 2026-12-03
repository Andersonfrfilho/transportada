/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { DeliveriesMap } from '@/components/DeliveriesMap.component'
import type { MapMarker } from './shared/mapBounds.service'
import { isTrackable, toDeliveryView } from './shared/deliveryStatus.service'
import { toPoint } from './shared/mapProjection.service'
import { formatShortDateTime } from '@/modules/shared/reportFormat.service'
import type { Delivery } from '@/modules/shared/portal.types'

/** Com nada na estrada o mapa mostra os destinos do período; acima disso fica ilegível. */
const MAX_DESTINATIONS = 300

const EVENT_LABEL: Readonly<Record<string, string>> = {
  arrived: 'chegada',
  delivered: 'entrega',
  departed: 'saída',
  occurrence: 'ocorrência',
  returned: 'devolução',
}

type DeliveriesMapSectionProps = Readonly<{
  deliveries: readonly Delivery[]
  /** Nome do filtro da lista quando há um ativo ("A caminho", "Entregues"…): o mapa mostra só essas notas. */
  filterLabel?: string | null
  /** Chave de acesso da nota selecionada na lista (ou `null`). Clicar no marcador chama `onSelect`. */
  selectedKey: string | null
  onSelect: (accessKey: string) => void
}>

function noteLabel(delivery: Delivery): string {
  return `Nota ${delivery.number}/${delivery.series}`
}

/** Posição do último evento da viagem (saída, chegada, entrega…), senão o endereço de entrega. */
function toMarker(delivery: Delivery, selectedKey: string | null): MapMarker | null {
  const event = delivery.lastEvent === null ? null : toPoint(delivery.lastEvent)
  const destination = delivery.destinationPoint === null ? null : toPoint(delivery.destinationPoint)
  const status = toDeliveryView(delivery).label
  const isTransit = isTrackable(delivery)

  if (isTransit && event !== null && delivery.lastEvent !== null) {
    const kind = EVENT_LABEL[delivery.lastEvent.kind] ?? 'evento'
    const when =
      delivery.lastEvent.occurredAt === null
        ? ''
        : ` às ${formatShortDateTime(delivery.lastEvent.occurredAt)}`
    return {
      destination: delivery.accessKey === selectedKey ? destination : null,
      id: delivery.accessKey,
      kind: 'position',
      label: `${noteLabel(delivery)} · ${status} · última ${kind}${when}`,
      point: event,
    }
  }
  if (destination === null) return null

  return {
    destination: null,
    id: delivery.accessKey,
    kind: 'destination',
    label: `${noteLabel(delivery)} · ${status} · destino ${[delivery.destinationCity, delivery.destinationState].filter(Boolean).join('/')}`,
    point: destination,
  }
}

/**
 * Mapa geral: as notas **a caminho** na posição do último evento registrado pela viagem (saída,
 * chegada, entrega, ocorrência) — decisão do dono em 03/12/2026, sem depender do rastro ao vivo.
 * Nota a caminho sem evento com coordenada aparece no endereço de entrega. Sem nada na estrada, o
 * mapa mostra os destinos das notas do período: ele nunca some.
 */
export function DeliveriesMapSection({
  deliveries,
  filterLabel = null,
  onSelect,
  selectedKey,
}: DeliveriesMapSectionProps) {
  const inTransit = useMemo(() => deliveries.filter(isTrackable), [deliveries])
  const isFiltered = filterLabel !== null
  const showingTransit = !isFiltered && inTransit.length > 0
  const markers = useMemo<MapMarker[]>(() => {
    const source = showingTransit ? inTransit : deliveries.slice(0, MAX_DESTINATIONS)
    return source.flatMap((delivery) => {
      const marker = toMarker(delivery, selectedKey)
      return marker === null ? [] : [marker]
    })
  }, [deliveries, inTransit, selectedKey, showingTransit])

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
      ? 'Laranja: onde a viagem registrou o último evento. Verde: endereço de entrega da nota sem posição ainda. Clique para ver a nota.'
      : 'Nenhuma nota na estrada agora; cada ponto é o endereço de entrega de uma nota do período.'

  return (
    <section aria-label="Mapa das entregas" className="panel map-panel">
      <div className="map-panel__head">
        <h2 className="panel__title">{title}</h2>
        <span className="map-panel__count">{count}</span>
      </div>
      {markers.length === 0 ? (
        <p className="map-panel__empty">
          As notas do período ainda não têm endereço localizado no mapa.
        </p>
      ) : (
        <DeliveriesMap
          ariaLabel={`Mapa com ${markers.length} nota(s)`}
          caption={caption}
          markers={markers}
          onSelect={onSelect}
          overview
          selectedId={selectedKey}
        />
      )}
    </section>
  )
}
