/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { Delivery } from '@/modules/shared/portal.types'
import { toDeliveryView } from './deliveryStatus.service'
import type { MapMarker } from './mapBounds.service'
import { mapMarkerLabel, toMapStatus } from './mapStatus.service'
import { toPoint, type Point } from './mapProjection.service'

type DeliveryMarkerParams = Readonly<{
  delivery: Delivery
  /** Barracão da empresa geocodificado; `null` quando a empresa não tem coordenada. */
  depot: Point | null
  now: Date
  selectedKey: string | null
}>

/**
 * Onde a nota aparece no mapa (decisão do dono, 03/12/2026): antes de sair está no barracão; a
 * caminho, no último evento com coordenada que o motorista lançou — e, sem nenhum ainda, saindo do
 * barracão, nunca no destinatário; entregue ou devolvida, no endereço de entrega, onde a carga
 * chegou. Sem barracão conhecido, a nota que dependia dele fica fora do mapa.
 */
export function toDeliveryMarker({
  delivery,
  depot,
  now,
  selectedKey,
}: DeliveryMarkerParams): MapMarker | null {
  const event = delivery.lastEvent === null ? null : toPoint(delivery.lastEvent)
  const destination = delivery.destinationPoint === null ? null : toPoint(delivery.destinationPoint)
  const { stage } = toDeliveryView(delivery)
  const status = toMapStatus(delivery, now)
  const base = {
    id: delivery.accessKey,
    label: mapMarkerLabel(delivery, status),
    status,
    vehicleCategory: delivery.vehicleCategory,
  }

  if (stage === 'delivered' || stage === 'returned') {
    if (destination === null) return null
    return { ...base, destination: null, kind: 'destination', point: destination }
  }

  const point = stage === 'transit' && event !== null ? event : depot
  if (point === null) return null

  return {
    ...base,
    destination: delivery.accessKey === selectedKey && stage === 'transit' ? destination : null,
    kind: 'position',
    point,
  }
}

/** A nota a caminho que ainda não tem evento com coordenada: aparece saindo do barracão. */
export function isLeavingDepot(delivery: Delivery): boolean {
  if (toDeliveryView(delivery).stage !== 'transit') return false

  return delivery.lastEvent === null || toPoint(delivery.lastEvent) === null
}
