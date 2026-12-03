/* Copyright (c) 2026 Ada Technology. MIT License. */
import { toDeliveryView } from './deliveryStatus.service'
import type { Delivery, DeliveryTimes } from '@/modules/shared/portal.types'

export type DeliveryForecast = Readonly<{
  at: string
  /** `true` quando veio da média do período, não da previsão gravada na parada. */
  isEstimated: boolean
}>

const HOUR_MS = 3_600_000

function addHours(start: string, hours: number | null): string | null {
  if (hours === null) return null
  const base = Date.parse(start)
  if (Number.isNaN(base)) return null

  return new Date(base + hours * HOUR_MS).toISOString()
}

/**
 * Previsão de conclusão da nota, a mesma regra do servidor: vale a previsão da parada; sem ela, a
 * nota a caminho termina em "carregada + média carregada→entregue" e a em separação em "emitida +
 * média emitida→entregue". Nota concluída (entregue ou devolvida) não tem previsão.
 */
export function forecastDelivery(
  delivery: Delivery,
  times: DeliveryTimes | null,
): DeliveryForecast | null {
  const { stage } = toDeliveryView(delivery)
  if (stage === 'delivered' || stage === 'returned') return null
  if (delivery.estimatedArrivalAt !== null) {
    return { at: delivery.estimatedArrivalAt, isEstimated: false }
  }
  if (times === null) return null
  const fromLoad =
    stage === 'transit' && delivery.loadedAt !== null
      ? addHours(delivery.loadedAt, times.stages.loadedToDelivered.hours)
      : null
  const at = fromLoad ?? addHours(delivery.issuedAt, times.stages.issuedToDelivered.hours)

  return at === null ? null : { at, isEstimated: true }
}
