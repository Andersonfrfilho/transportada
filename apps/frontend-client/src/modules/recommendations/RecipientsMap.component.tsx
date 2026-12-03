/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { DeliveriesMap } from '@/components/DeliveriesMap.component'
import { MapStatusPin } from '@/components/MapStatusPin.component'
import type { ServedRecipient } from '@/modules/shared/recommendation.types'
import { toRecipientMarkers } from './recommendation.service'

type RecipientsMapProps = Readonly<{
  onSelect: (index: number) => void
  rows: readonly ServedRecipient[]
  selectedIndex: number | null
}>

/** Os clientes da página no mapa; sem coordenada não há pino, e a legenda separa quem esfriou. */
export function RecipientsMap({ onSelect, rows, selectedIndex }: RecipientsMapProps) {
  const markers = useMemo(() => toRecipientMarkers(rows), [rows])
  if (markers.length === 0) return null
  const inactive = markers.filter((marker) => marker.status === 'late').length

  return (
    <section aria-label="Mapa dos clientes" className="panel map-panel">
      <div className="map-panel__head">
        <h2 className="panel__title">Onde estão os seus clientes</h2>
        <span className="map-panel__count">
          {markers.length} no mapa · {rows.length - markers.length} sem endereço localizado
        </span>
      </div>
      <DeliveriesMap
        ariaLabel={`Mapa com ${markers.length} cliente(s)`}
        caption="Cada pino é um cliente da página; os inativos aparecem em alerta."
        markers={markers}
        onSelect={(id) => onSelect(Number(id))}
        overview
        selectedId={selectedIndex === null ? null : String(selectedIndex)}
      />
      <ul aria-label="Legenda do mapa" className="map-status-legend">
        <li className="map-status-legend__item">
          <MapStatusPin status="delivered" />
          <span>Ativos</span>
          <strong>{markers.length - inactive}</strong>
        </li>
        <li className="map-status-legend__item">
          <MapStatusPin status="late" />
          <span>Inativos</span>
          <strong>{inactive}</strong>
        </li>
      </ul>
    </section>
  )
}
