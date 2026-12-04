/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B4: a rota marcada por ordem. **Confidencialidade:** a numeração é a ordem RELATIVA entre as
 * paradas do próprio contratante na viagem (1..n), nunca a posição real da parada no roteiro, que pode revelar
 * quantas entregas de outros clientes existem entre as dele. Só entra aqui linha que o recorte do contratante já
 * filtrou; a parada de outro contratante nem chega a esta função.
 */
import {
  resolveContractorVehicleCategory,
  type ContractorVehicleCategory,
} from './contractor-vehicle-category.policy.js'

export type ContractorRouteRow = {
  readonly accessKey: string
  readonly isDelivered: boolean
  readonly isReturned: boolean
  readonly latitude: string
  readonly longitude: string
  /** Posição real da parada no roteiro: serve só para ordenar aqui e nunca sai. */
  readonly sequence: bigint
  readonly stopId: string
  readonly tripId: string
  readonly trailerVehicleId: string | null
  readonly vehicleType: string | null
}

export type ContractorRouteStopState = 'delivered' | 'open' | 'returned'

export type ContractorRouteStop = {
  readonly accessKeys: readonly string[]
  readonly isNext: boolean
  readonly latitude: string
  readonly longitude: string
  readonly order: number
  readonly state: ContractorRouteStopState
}

export type ContractorDeliveryRoute = {
  readonly stops: readonly ContractorRouteStop[]
  readonly vehicleCategory: ContractorVehicleCategory
}

/** Aberta se alguma nota dele nela ainda não fechou; senão devolvida se alguma voltou; senão entregue. */
function resolveStopState(rows: readonly ContractorRouteRow[]): ContractorRouteStopState {
  if (rows.some((row) => !row.isDelivered && !row.isReturned)) return 'open'
  if (rows.some((row) => row.isReturned)) return 'returned'

  return 'delivered'
}

function groupBy<TKey>(
  rows: readonly ContractorRouteRow[],
  keyOf: (row: ContractorRouteRow) => TKey,
): Map<TKey, ContractorRouteRow[]> {
  const groups = new Map<TKey, ContractorRouteRow[]>()
  for (const row of rows) {
    const key = keyOf(row)
    groups.set(key, [...(groups.get(key) ?? []), row])
  }

  return groups
}

function buildRoute(tripRows: readonly ContractorRouteRow[]): ContractorDeliveryRoute | null {
  const stops = [...groupBy(tripRows, (row) => row.stopId).values()]
    .map((rows) => ({ rows, sequence: rows[0]?.sequence ?? 0n }))
    .sort((left, right) =>
      left.sequence < right.sequence ? -1 : left.sequence > right.sequence ? 1 : 0,
    )
  const first = stops[0]?.rows[0]
  if (first === undefined) return null
  const states = stops.map((stop) => resolveStopState(stop.rows))
  const nextIndex = states.indexOf('open')

  return {
    stops: stops.map((stop, index) => ({
      accessKeys: [...new Set(stop.rows.map((row) => row.accessKey))].sort(),
      isNext: index === nextIndex,
      latitude: stop.rows[0]?.latitude ?? first.latitude,
      longitude: stop.rows[0]?.longitude ?? first.longitude,
      order: index + 1,
      state: states[index] ?? 'open',
    })),
    vehicleCategory: resolveContractorVehicleCategory({
      hasTrailer: first.trailerVehicleId !== null,
      vehicleType: first.vehicleType,
    }),
  }
}

export function buildContractorDeliveryRoutes(
  rows: readonly ContractorRouteRow[],
): readonly ContractorDeliveryRoute[] {
  const routes = [...groupBy(rows, (row) => row.tripId).values()].map(buildRoute)

  return routes.filter((route): route is ContractorDeliveryRoute => route !== null)
}
