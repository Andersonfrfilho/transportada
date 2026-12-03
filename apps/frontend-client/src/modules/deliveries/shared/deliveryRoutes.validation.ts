/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  DeliveryRoute,
  DeliveryRouteStop,
  DeliveryVehicleCategory,
} from '@/modules/shared/portal.types'

const COORDINATE = /^-?\d+(\.\d+)?$/u
const STOP_STATES: ReadonlySet<unknown> = new Set(['delivered', 'open', 'returned'])
const VEHICLE_CATEGORIES: ReadonlySet<unknown> = new Set([
  'motorcycle',
  'semitrailer',
  'truck',
  'unknown',
  'utility',
  'van',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readStop(value: unknown): DeliveryRouteStop | null {
  if (!isRecord(value)) return null
  const { accessKeys, isNext, latitude, longitude, order, state } = value
  if (typeof latitude !== 'string' || !COORDINATE.test(latitude)) return null
  if (typeof longitude !== 'string' || !COORDINATE.test(longitude)) return null
  if (typeof order !== 'number' || !Number.isInteger(order) || order < 1) return null
  if (!STOP_STATES.has(state) || !Array.isArray(accessKeys)) return null

  return {
    accessKeys: accessKeys.filter((key): key is string => typeof key === 'string'),
    isNext: isNext === true,
    latitude,
    longitude,
    order,
    state: state as DeliveryRouteStop['state'],
  }
}

/**
 * Cópia campo a campo do que o portal desenha: posição real, id e placa que um servidor errado mandasse não
 * atravessam esta fronteira. Rota sem parada legível some, e as paradas saem pela ordem relativa.
 */
export function toDeliveryRoutes(payload: unknown): readonly DeliveryRoute[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return []

  return payload.data.flatMap((route): DeliveryRoute[] => {
    if (!isRecord(route) || !Array.isArray(route.stops)) return []
    const stops = route.stops
      .map(readStop)
      .filter((stop): stop is DeliveryRouteStop => stop !== null)
      .sort((left, right) => left.order - right.order)
    if (stops.length === 0) return []

    return [
      {
        stops,
        vehicleCategory: (VEHICLE_CATEGORIES.has(route.vehicleCategory)
          ? route.vehicleCategory
          : 'unknown') as DeliveryVehicleCategory,
      },
    ]
  })
}
