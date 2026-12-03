/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B3: o portal desenha o ícone do veículo pelo TIPO, nunca pela placa. A categoria é a
 * única coisa do veículo que sai da API; tipo desconhecido, viagem sem veículo e tipo novo caem em
 * `unknown`, que o portal desenha como caminhão genérico.
 */
export const CONTRACTOR_VEHICLE_CATEGORIES = [
  'motorcycle',
  'utility',
  'van',
  'truck',
  'semitrailer',
  'unknown',
] as const

export type ContractorVehicleCategory = (typeof CONTRACTOR_VEHICLE_CATEGORIES)[number]

const CATEGORY_BY_VEHICLE_TYPE: Readonly<Record<string, ContractorVehicleCategory>> = {
  car: 'utility',
  motorcycle: 'motorcycle',
  three_quarter: 'truck',
  toco: 'truck',
  tractor_unit: 'truck',
  truck: 'truck',
  utility: 'utility',
  van: 'van',
  vuc: 'truck',
}

export type ResolveContractorVehicleCategoryParams = {
  /** A viagem tem carreta atrelada (spec 147): o conjunto vale como carreta, não como cavalo. */
  readonly hasTrailer: boolean
  readonly vehicleType: string | null
}

export function resolveContractorVehicleCategory({
  hasTrailer,
  vehicleType,
}: ResolveContractorVehicleCategoryParams): ContractorVehicleCategory {
  if (vehicleType === null || vehicleType === '') return 'unknown'
  if (hasTrailer) return 'semitrailer'

  return CATEGORY_BY_VEHICLE_TYPE[vehicleType] ?? 'unknown'
}
