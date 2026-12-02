/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  DRIVER_ADDRESS_KEYS,
  DRIVER_AVAILABILITY_KEYS,
  DRIVER_COVERAGE_KEYS,
  DRIVER_DETAIL_KEYS,
  DRIVER_GAIN_KEYS,
  DRIVER_PENALTY_KEYS,
  DRIVER_SCORE_RESULT_KEYS,
  DRIVER_SCORE_RESULT_OPTIONAL_KEYS,
  DRIVER_VEHICLE_LINK_KEYS,
  DRIVER_VEHICLE_PAIR_KEYS,
  FLEET_CAPABILITY_KEYS,
  FLEET_ERROR,
  FREIGHT_REGION_CITY_KEYS,
  FREIGHT_REGION_IMPORT_SUMMARY_KEYS,
  FREIGHT_REGION_KEYS,
  FREIGHT_REGION_RATE_KEYS,
  OWNER_KEYS,
  VEHICLE_COST_BREAKDOWN_KEYS,
  VEHICLE_DETAIL_KEYS,
  VEHICLE_FUEL_PRICE_KEYS,
} from './fleet.constant'
import { FREIGHT_VEHICLE_CLASSES } from '../../shared/freightClass.constant'
import { DRIVER_COVERAGE_SCOPES, type FleetDriverCoverage } from './driverCoverage.service'
import type {
  FreightRegion,
  FreightRegionImportSummary,
  FreightRegionPage,
} from './freightRegion.types'
import { FREIGHT_REGION_STATUS } from './freightRegion.types'
import type {
  FleetCapabilities,
  FleetDriverAvailability,
  FleetDriverDetail,
  FleetDriverListItem,
  FleetDriverPage,
  FleetDriverGain,
  FleetDriverPenalty,
  FleetDriverScoreResult,
  FleetDriverVehicleLink,
  FleetDriverVehiclePair,
  FleetVehicleCatalogResult,
  FleetVehicleDetail,
  FleetVehiclePage,
} from './fleet.types'
import {
  DRIVER_GAIN_KINDS,
  DRIVER_PENALTY_REASONS,
  FLEET_VEHICLE_CATALOG_SOURCE,
} from './fleet.types'
import { VEHICLE_TYPES } from '@/modules/shared/vehicleType.constant'
import type { VehicleReference } from './vehicleSuggestion.service'
import {
  FLEET_ENUMS,
  hasEveryKey,
  hasOnlyKeys,
  isBoolean,
  isDecimalString,
  isNullableDecimalString,
  isNullableString,
  isOneOf,
  isRecord,
  isString,
  isUnsignedIntegerNumber,
  isUnsignedIntegerString,
} from './fleetGuards.validation'

function invalid(): Error {
  return new Error(FLEET_ERROR.RESPONSE_INVALID)
}

function isOwner(value: unknown): boolean {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, OWNER_KEYS) &&
    hasEveryKey(value, OWNER_KEYS) &&
    isString(value.name) &&
    isString(value.rntrc) &&
    isString(value.state) &&
    isString(value.taxId) &&
    isOneOf(value.taxRegime, FLEET_ENUMS.taxRegime)
  )
}

/** Parcela ausente e parcela zerada dizem coisas diferentes: a chave só existe quando há custo. */
function isCostBreakdown(value: unknown): boolean {
  if (value === null) return true
  if (!isRecord(value) || !hasOnlyKeys(value, VEHICLE_COST_BREAKDOWN_KEYS)) return false

  return VEHICLE_COST_BREAKDOWN_KEYS.every(
    (key) => value[key] === undefined || isDecimalString(value[key]),
  )
}

function isFuelPrice(value: unknown): boolean {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, VEHICLE_FUEL_PRICE_KEYS) &&
    hasEveryKey(value, VEHICLE_FUEL_PRICE_KEYS) &&
    isDecimalString(value.pricePerUnit) &&
    isOneOf(value.source, FLEET_ENUMS.fuelPriceSource) &&
    isOneOf(value.unit, FLEET_ENUMS.fuelUnit) &&
    isNullableString(value.weekEndingOn)
  )
}

function isRegionCity(value: unknown): boolean {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, FREIGHT_REGION_CITY_KEYS) &&
    hasEveryKey(value, FREIGHT_REGION_CITY_KEYS) &&
    isString(value.city) &&
    isString(value.state)
  )
}

/** O valor pago ao motorista chega como decimal string; número binário aqui é resposta inválida. */
function isRegionRate(value: unknown): boolean {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, FREIGHT_REGION_RATE_KEYS) &&
    hasEveryKey(value, FREIGHT_REGION_RATE_KEYS) &&
    isDecimalString(value.driverAmount) &&
    isOneOf(value.freightClass, FREIGHT_VEHICLE_CLASSES)
  )
}

function isFreightRegion(value: unknown): value is FreightRegion {
  if (!isRecord(value)) return false
  if (!hasOnlyKeys(value, FREIGHT_REGION_KEYS) || !hasEveryKey(value, FREIGHT_REGION_KEYS)) {
    return false
  }
  return (
    Array.isArray(value.cities) &&
    value.cities.every(isRegionCity) &&
    isString(value.code) &&
    isString(value.createdAt) &&
    isString(value.id) &&
    isString(value.name) &&
    Array.isArray(value.rates) &&
    value.rates.every(isRegionRate) &&
    isOneOf(value.status, FREIGHT_REGION_STATUS) &&
    isString(value.updatedAt) &&
    isUnsignedIntegerString(value.version) &&
    isUnsignedIntegerNumber(value.zone)
  )
}

function isImportSummary(value: unknown): value is FreightRegionImportSummary {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, FREIGHT_REGION_IMPORT_SUMMARY_KEYS) &&
    hasEveryKey(value, FREIGHT_REGION_IMPORT_SUMMARY_KEYS) &&
    isUnsignedIntegerNumber(value.created) &&
    isUnsignedIntegerNumber(value.deactivated) &&
    isUnsignedIntegerNumber(value.updated)
  )
}

function isVehicle(value: unknown): value is FleetVehicleDetail {
  if (!isRecord(value)) return false
  if (!hasOnlyKeys(value, VEHICLE_DETAIL_KEYS) || !hasEveryKey(value, VEHICLE_DETAIL_KEYS)) {
    return false
  }
  return (
    isDecimalString(value.acquisitionAmount) &&
    isDecimalString(value.annualInsuranceAmount) &&
    isDecimalString(value.annualVehicleTaxAmount) &&
    isDecimalString(value.averageConsumption) &&
    isUnsignedIntegerNumber(value.axleCount) &&
    isOneOf(value.bodyType, FLEET_ENUMS.bodyType) &&
    isString(value.brand) &&
    isDecimalString(value.capacityCubicMeters) &&
    isDecimalString(value.capacityKilograms) &&
    isDecimalString(value.cargoHeightMeters) &&
    isDecimalString(value.cargoLengthMeters) &&
    isDecimalString(value.cargoWidthMeters) &&
    isString(value.color) &&
    isNullableDecimalString(value.costPerKilometer) &&
    isCostBreakdown(value.costPerKilometerBreakdown) &&
    isNullableString(value.costsUpdatedAt) &&
    isString(value.createdAt) &&
    isNullableString(value.defaultTrailerVehicleId) &&
    isString(value.fleetNumber) &&
    (value.fuelPrice === null || isFuelPrice(value.fuelPrice)) &&
    isOneOf(value.fuelType, FLEET_ENUMS.fuelType) &&
    isBoolean(value.hasAutomaticTollPayment) &&
    isString(value.id) &&
    isString(value.model) &&
    isUnsignedIntegerNumber(value.modelYear) &&
    isNullableDecimalString(value.monthlyFixedCost) &&
    isDecimalString(value.monthlyInstallmentAmount) &&
    (value.owner === null || isOwner(value.owner)) &&
    isOneOf(value.ownership, FLEET_ENUMS.ownership) &&
    isString(value.plate) &&
    isString(value.renavam) &&
    isOneOf(value.role, FLEET_ENUMS.role) &&
    isDecimalString(value.secondaryAverageConsumption) &&
    (value.secondaryFuelPrice === null || isFuelPrice(value.secondaryFuelPrice)) &&
    (value.secondaryFuelType === '' || isOneOf(value.secondaryFuelType, FLEET_ENUMS.fuelType)) &&
    isString(value.state) &&
    isOneOf(value.status, FLEET_ENUMS.vehicleStatus) &&
    isDecimalString(value.tareWeightKilograms) &&
    isString(value.updatedAt) &&
    isUnsignedIntegerString(value.version) &&
    (value.vehicleType === '' || isOneOf(value.vehicleType, FLEET_ENUMS.vehicleType))
  )
}

function isDriverAddress(value: unknown): boolean {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, DRIVER_ADDRESS_KEYS) &&
    hasEveryKey(value, DRIVER_ADDRESS_KEYS) &&
    DRIVER_ADDRESS_KEYS.every((key) => isString(value[key]))
  )
}

/** ADR-0070 §5: a nota é inteira de 0 a 100, ou `null` sem histórico. */
function isDriverScore(value: unknown): value is number | null {
  if (value === null) return true
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100
}

function isDriver(value: unknown): value is FleetDriverDetail {
  if (!isRecord(value)) return false
  if (!hasOnlyKeys(value, DRIVER_DETAIL_KEYS) || !hasEveryKey(value, DRIVER_DETAIL_KEYS)) {
    return false
  }
  return (
    isDriverAddress(value.address) &&
    (value.anttCategory === '' || isOneOf(value.anttCategory, FLEET_ENUMS.taxRegime)) &&
    isBoolean(value.canActAsHelper) &&
    isBoolean(value.canDrive) &&
    isNullableString(value.helperDailyRate) &&
    isNullableString(value.birthDate) &&
    (value.identityDocumentIssuer === '' ||
      isOneOf(value.identityDocumentIssuer, FLEET_ENUMS.identityDocumentIssuer)) &&
    (value.licenseCategory === '' || isOneOf(value.licenseCategory, FLEET_ENUMS.licenseCategory)) &&
    isNullableString(value.firstLicenseAt) &&
    isNullableString(value.licenseExpiresAt) &&
    isString(value.createdAt) &&
    isString(value.email) &&
    isString(value.id) &&
    isString(value.licenseNumber) &&
    isDriverAddress(value.linkedAddress) &&
    isString(value.linkedLegalName) &&
    isString(value.linkedTaxId) &&
    isNullableString(value.membershipId) &&
    isString(value.name) &&
    isString(value.phone) &&
    isString(value.pixKey) &&
    (value.pixKeyType === '' || isOneOf(value.pixKeyType, FLEET_ENUMS.pixKeyType)) &&
    isString(value.rntrc) &&
    isOneOf(value.status, FLEET_ENUMS.driverStatus) &&
    isString(value.taxId) &&
    isString(value.updatedAt) &&
    isUnsignedIntegerString(value.version)
  )
}

/** ADR-0070 §7: nunca uma coordenada aqui — só o motivo, os pontos e as datas. */
function isDriverPenalty(value: unknown): value is FleetDriverPenalty {
  if (!isRecord(value)) return false
  if (!hasOnlyKeys(value, DRIVER_PENALTY_KEYS) || !hasEveryKey(value, DRIVER_PENALTY_KEYS)) {
    return false
  }
  return (
    isString(value.deliveredAt) &&
    isString(value.documentNumber) &&
    isString(value.expiresAt) &&
    Number.isInteger(value.points) &&
    isOneOf(value.reason, DRIVER_PENALTY_REASONS) &&
    isString(value.tripDocumentId)
  )
}

/** Spec 352: nunca uma coordenada aqui — só o tipo do ganho, os pontos e a data. */
function isDriverGain(value: unknown): value is FleetDriverGain {
  if (!isRecord(value)) return false
  if (!hasOnlyKeys(value, DRIVER_GAIN_KEYS) || !hasEveryKey(value, DRIVER_GAIN_KEYS)) return false
  return (
    isString(value.deliveredAt) &&
    isString(value.documentNumber) &&
    isOneOf(value.kind, DRIVER_GAIN_KINDS) &&
    Number.isInteger(value.points) &&
    isString(value.tripDocumentId)
  )
}

function isDriverScoreResult(
  value: unknown,
): value is Omit<FleetDriverScoreResult, 'gains'> & {
  readonly gains?: readonly FleetDriverGain[]
} {
  if (!isRecord(value)) return false
  const allowedKeys = [...DRIVER_SCORE_RESULT_KEYS, ...DRIVER_SCORE_RESULT_OPTIONAL_KEYS]
  if (!hasOnlyKeys(value, allowedKeys) || !hasEveryKey(value, DRIVER_SCORE_RESULT_KEYS)) {
    return false
  }
  return (
    isDriverScore(value.score) &&
    Array.isArray(value.penalties) &&
    value.penalties.every(isDriverPenalty) &&
    (value.gains === undefined || (Array.isArray(value.gains) && value.gains.every(isDriverGain)))
  )
}

function isDriverVehiclePair(value: unknown): value is FleetDriverVehiclePair {
  if (!isRecord(value)) return false
  if (
    !hasOnlyKeys(value, DRIVER_VEHICLE_PAIR_KEYS) ||
    !hasEveryKey(value, DRIVER_VEHICLE_PAIR_KEYS)
  ) {
    return false
  }
  return isString(value.driverId) && isString(value.vehicleId)
}

function isDriverVehicleLink(value: unknown): value is FleetDriverVehicleLink {
  if (!isRecord(value)) return false
  if (
    !hasOnlyKeys(value, DRIVER_VEHICLE_LINK_KEYS) ||
    !hasEveryKey(value, DRIVER_VEHICLE_LINK_KEYS)
  ) {
    return false
  }
  return (
    isString(value.assignedAt) &&
    isString(value.id) &&
    typeof value.ownedByDriver === 'boolean' &&
    isVehicle(value.vehicle)
  )
}

/** Zona não carrega cidade e cidade sem cidade não cobre nada — as duas metades do CHECK. */
function isDriverAvailability(value: unknown): value is FleetDriverAvailability {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, DRIVER_AVAILABILITY_KEYS) &&
    hasEveryKey(value, DRIVER_AVAILABILITY_KEYS) &&
    DRIVER_AVAILABILITY_KEYS.every((key) => typeof value[key] === 'boolean')
  )
}

const isFilledText = (value: unknown): boolean => isString(value) && value.trim() !== ''

/** A zona inteira não tem cidade: a API manda `""` (coluna `not null default ''`), e `null` também serve. */
const isAbsentText = (value: unknown): boolean => value === null || value === ''

function isDriverCoverage(value: unknown): value is FleetDriverCoverage {
  if (!isRecord(value)) return false
  if (!hasOnlyKeys(value, DRIVER_COVERAGE_KEYS) || !hasEveryKey(value, DRIVER_COVERAGE_KEYS)) {
    return false
  }
  const isCityScope = value.scope === 'city'
  return (
    (isCityScope ? isFilledText(value.city) : isAbsentText(value.city)) &&
    (isCityScope ? isFilledText(value.state) : isAbsentText(value.state)) &&
    isString(value.code) &&
    isString(value.name) &&
    isString(value.regionId) &&
    isOneOf(value.scope, DRIVER_COVERAGE_SCOPES) &&
    isUnsignedIntegerNumber(value.zone)
  )
}

function isCapabilities(value: unknown): value is FleetCapabilities {
  if (!isRecord(value)) return false
  if (!hasOnlyKeys(value, FLEET_CAPABILITY_KEYS) || !hasEveryKey(value, FLEET_CAPABILITY_KEYS)) {
    return false
  }
  return typeof value.vehicleCatalog === 'boolean'
}

function isCatalogOption(value: unknown): boolean {
  return isRecord(value) && isString(value.code) && isString(value.name)
}

/**
 * ⚠️ `vehicleType` é validado contra o catálogo **mais a string vazia**, que é o implemento — o tipo
 * pertence a quem traciona. Recusar o vazio derrubaria a lista inteira por causa das duas linhas de
 * carreta, e a sugestão sumiria de todos os tipos.
 *
 * A carga é `null` quando o mercado não publica: `undefined` seria o campo ausente, e ausência de
 * campo é resposta de outra versão da API.
 */
function isVehicleReference(value: unknown): value is VehicleReference {
  return (
    isRecord(value) &&
    isString(value.bodyType) &&
    isDecimalString(value.cargoHeightM) &&
    isDecimalString(value.cargoLengthM) &&
    isDecimalString(value.cargoWidthM) &&
    (value.maxPayloadKg === null || isDecimalString(value.maxPayloadKg)) &&
    (value.vehicleType === '' || isOneOf(value.vehicleType, VEHICLE_TYPES))
  )
}

function isCatalogResult(value: unknown): value is FleetVehicleCatalogResult {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isCatalogOption) &&
    isOneOf(value.source, FLEET_VEHICLE_CATALOG_SOURCE)
  )
}

function readPage<TItem>(
  input: unknown,
  itemFromApi: (item: unknown) => TItem,
): {
  readonly items: readonly TItem[]
  readonly nextCursor: null | string
} {
  if (!isRecord(input) || !Array.isArray(input.data) || !isRecord(input.page)) throw invalid()
  const nextCursor = input.page.nextCursor
  if (!isNullableString(nextCursor)) throw invalid()
  return { items: input.data.map(itemFromApi), nextCursor }
}

export function createFleetResponseAdapters() {
  function vehicleFromApi(input: unknown): FleetVehicleDetail {
    if (!isVehicle(input)) throw invalid()
    return input
  }

  function driverFromApi(input: unknown): FleetDriverDetail {
    if (!isDriver(input)) throw invalid()
    return input
  }

  /** Spec 159 RF10: só a listagem carrega `score`; a ficha criada/editada continua sem ele. */
  function scoredDriverFromApi(input: unknown): FleetDriverListItem {
    if (!isRecord(input)) throw invalid()
    const { score, ...driver } = input
    if (!isDriverScore(score)) throw invalid()
    return { ...driverFromApi(driver), score }
  }

  return {
    capabilitiesFromApi(input: unknown): FleetCapabilities {
      if (!isCapabilities(input)) throw invalid()
      return input
    },
    catalogResultFromApi(input: unknown): FleetVehicleCatalogResult {
      if (!isCatalogResult(input)) throw invalid()
      return input
    },
    vehicleReferencesFromApi(input: unknown): readonly VehicleReference[] {
      if (!Array.isArray(input) || !input.every(isVehicleReference)) throw invalid()
      return input
    },
    driverAvailabilityFromApi(input: unknown): FleetDriverAvailability {
      if (!isDriverAvailability(input)) throw invalid()
      return input
    },
    driverFromApi,
    driverListFromApi(input: unknown): FleetDriverPage {
      return readPage(input, scoredDriverFromApi)
    },
    driverScoreFromApi(input: unknown): FleetDriverScoreResult {
      if (!isDriverScoreResult(input)) throw invalid()
      return { ...input, gains: input.gains ?? [] }
    },
    driverCoverageListFromApi(input: unknown): readonly FleetDriverCoverage[] {
      if (!isRecord(input) || !Array.isArray(input.data)) throw invalid()
      return input.data.map((item) => {
        if (!isDriverCoverage(item)) throw invalid()
        // O resto da ficha lê "sem cidade" como `null`; o vazio da API não passa daqui
        return item.scope === 'city' ? item : { ...item, city: null, state: null }
      })
    },
    driverVehicleListFromApi(input: unknown): readonly FleetDriverVehicleLink[] {
      if (!isRecord(input) || !Array.isArray(input.data)) throw invalid()
      return input.data.map((item) => {
        if (!isDriverVehicleLink(item)) throw invalid()
        return item
      })
    },
    driverVehiclePairListFromApi(input: unknown): readonly FleetDriverVehiclePair[] {
      if (!isRecord(input) || !Array.isArray(input.data)) throw invalid()
      return input.data.map((item) => {
        if (!isDriverVehiclePair(item)) throw invalid()
        return item
      })
    },
    freightRegionFromApi(input: unknown): FreightRegion {
      if (!isFreightRegion(input)) throw invalid()
      return input
    },
    freightRegionImportSummaryFromApi(input: unknown): FreightRegionImportSummary {
      if (!isImportSummary(input)) throw invalid()
      return input
    },
    freightRegionListFromApi(input: unknown): FreightRegionPage {
      return readPage(input, (item) => {
        if (!isFreightRegion(item)) throw invalid()
        return item
      })
    },
    vehicleFromApi,
    vehicleListFromApi(input: unknown): FleetVehiclePage {
      return readPage(input, vehicleFromApi)
    },
  }
}
