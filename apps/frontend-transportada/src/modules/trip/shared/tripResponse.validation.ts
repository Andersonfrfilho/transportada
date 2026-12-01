/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { TripDeliveryProof } from './canhotoBatchSelection.service'
import type { DeliveryProof } from './deliveryProof.service'
import { isCanhotoMismatch, withoutMalformedCanhotoMismatch } from './canhotoMismatch.validation'
import { readTripListOccupancy } from './tripListOccupancy.validation'
import {
  OCCURRENCE_ATTACHMENT_MODES,
  OCCURRENCE_ITEMS_MODES,
  OCCURRENCE_MOMENTS,
  OCCURRENCE_PHOTO_MINIMUM_COUNT,
  OCCURRENCE_TYPE_CONTRACTOR_SCOPE,
  OCCURRENCE_TYPE_FLOWS,
  type OccurrenceMoment,
  type OccurrenceType,
  type OccurrenceTypeContractor,
} from './occurrence.constant'
import {
  TRIP_FIELD_CHANNELS,
  TRIP_TIMELINE_KINDS,
  TRIP_TIMELINE_LOCATION_STATES,
} from './trip.types'
import type {
  FieldOccurrenceType,
  RegisteredOccurrence,
  OccurrenceWriteResult,
  TripDocumentProduct,
  OccurrenceCancellation,
  OccurrenceCorrection,
  OccurrenceProduct,
  TripOccurrence,
  TripCargoLayout,
  TripCargoLayoutPoll,
  TripCargoLayoutState,
  TripCargoPreview,
  TripCargoWeight,
  TripOccupancy,
  TripPendingMeasurement,
  TripTimelineAddressChange,
  TripTimelineDocumentReference,
  TripTimelineItem,
  TripTimelineLocation,
  TripTimelineOccurrenceReference,
  TripTimelinePage,
  TripTimelineStopReference,
  TripWeightConcentration,
} from './trip.types'
import {
  AXLE_COUNT_SOURCES,
  ROUTE_CHOICE_CRITERIA,
  ROUTE_COST_GAPS,
  DEPOT_ORIGIN_SOURCES,
  ROUTE_DEPOT_ABSENCES,
  ROUTE_GEOMETRY_SOURCES,
  TOLL_CATALOG_STATUSES,
  TOLL_PAYMENT_MODES,
  type RouteGeometry,
  type DepotDescription,
  type RouteGeometryDepot,
  type RouteGeometryLeg,
  type RouteGeometryOption,
  type RouteGeometryToll,
  type RouteGeometryTollBooth,
  type TollCatalogView,
} from './routeGeometry.service'
import {
  BATCH_STATUS_RESULT_KEYS,
  BATCH_STATUS_RESULT_OPTIONAL_KEYS,
  CAPACITY_UNKNOWN_REASONS,
  DELIVERY_ADDRESS_OVERRIDE_KEYS,
  STOP_ADDRESS_COMPONENTS_KEYS,
  TRANSITION_RESULT_KEYS,
  TRANSITION_RESULT_OPTIONAL_KEYS,
  TRIP_DETAIL_KEYS,
  TRIP_DETAIL_OPTIONAL_KEYS,
  STOP_ORDER_ERROR_CODES,
  STOP_ORDER_SOURCES,
  AUTO_ORDER_STOPS_STATUSES,
  DELIVERY_PROOF_KEYS,
  DELIVERY_PROOF_RECEIVED_BY_KEYS,
  DELIVERY_PROOF_RECEIVED_BY_OPTIONS,
  DELIVERY_PROOF_CANHOTO_READ_SOURCE_OPTIONS,
  DELIVERY_PROOF_CANHOTO_REVIEW_OPTIONS,
  DELIVERY_PROOF_CANHOTO_REVIEW_ORIGIN_OPTIONS,
  DELIVERY_PROOF_CANHOTO_REVIEW_REASON_OPTIONS,
  DELIVERY_PROOF_OPTIONAL_KEYS,
  DELIVERY_PROOF_PROCESSING_STATE_OPTIONS,
  DELIVERY_PROOF_PUNCTUALITY_OPTIONS,
  TRIP_DOCUMENT_PRODUCT_KEYS,
  TRIP_OCCURRENCE_KEYS,
  TRIP_CARGO_WEIGHT_KEYS,
  TRIP_OCCUPANCY_KEYS,
  TRIP_DOCUMENT_DETAIL_KEYS,
  TRIP_DOCUMENT_DETAIL_OPTIONAL_KEYS,
  TRIP_DOCUMENT_FREIGHT_SOURCES,
  TRIP_DOCUMENT_KEYS,
  TRIP_CREW_ROLES,
  TRIP_DRIVER_KEYS,
  TRIP_DRIVER_OPTIONAL_KEYS,
  TRIP_ERROR,
  FIELD_REPORT_ID_RESULT_KEYS,
  FIELD_TRIP_STEP_RESULT_KEYS,
  TRIP_AMOUNTS_KEYS,
  TRIP_AMOUNTS_OPTIONAL_KEYS,
  TRIP_KEYS,
  TRIP_OPTIONAL_KEYS,
  TRIP_REVENUE_SOURCES,
  TRIP_STATUS_RESULT_KEYS,
  TRIP_STOP_KEYS,
  TRIP_STOP_OPTIONAL_KEYS,
  TRIP_CARGO_LAYOUT_STATE_KEYS,
  TRIP_CARGO_LAYOUT_POLL_KEYS,
  TRIP_OCCURRENCE_OPTIONAL_KEYS,
  FIELD_OCCURRENCE_TYPE_KEYS,
  FIELD_OCCURRENCE_TYPE_OPTIONAL_KEYS,
  REPORT_FIELD_DELIVERY_RESULT_KEYS,
  TRIP_TIMELINE_ADDRESS_CHANGE_KEYS,
  TRIP_TIMELINE_ITEM_KEYS,
  TRIP_TIMELINE_ITEM_OPTIONAL_KEYS,
  TRIP_TIMELINE_LOCATION_KEYS,
  TRIP_TIMELINE_STOP_REFERENCE_KEYS,
  TRIP_TIMELINE_DOCUMENT_REFERENCE_KEYS,
  TRIP_TIMELINE_OCCURRENCE_REFERENCE_KEYS,
  TRIP_TIMELINE_OCCURRENCE_REFERENCE_OPTIONAL_KEYS,
  TRIP_TRAILER_KEYS,
} from './trip.constant'
import { hasValidReturnRequirementFields } from './returnRequirementFields.validation'
import {
  CONTRACTOR_REPLY_TYPE_KEYS,
  hasValidContractorReplyObject,
  hasValidContractorReplyTypeFields,
} from './occurrenceContractorReply.validation'
import {
  SCANNED_NFE_STATUS,
  TRIP_BATCH_ITEM_OUTCOME,
  TRIP_DISPATCH_BLOCKED_CODES,
  TRIP_DOCUMENT_READINESS_REASONS,
  TRIP_FISCAL_READINESS_STATES,
  TRIP_DESTINATION_ORIGINS,
  TRIP_DOCUMENT_SEPARATION_STATUS,
  TRIP_STATUS,
  CARGO_LAYOUT_STATUSES,
} from './trip.types'
import type {
  AutoDispatchOutcome,
  BatchStatusResult,
  CancelTripResult,
  DeliveryAddressOverride,
  DispatchTripResult,
  FieldReportIdResult,
  FieldTripStepResult,
  PlanTripRouteResult,
  ReportFieldDeliveryResult,
  AutoOrderTripStopsResult,
  ReorderTripStopsResult,
  ScannedNfeDocument,
  LinkTripDocumentsBatchResult,
  TripCandidateDocumentPage,
  StopAddressComponents,
  Trip,
  TripDetail,
  TripDocument,
  TripDocumentBatchItemResult,
  TripCteBatchResult,
  TripMdfeRequirement,
  TripDocumentDetail,
  TripDocumentReadiness,
  TripDriverLine,
  TripFiscalReadiness,
  TripPage,
  TripStatus,
  TripStopDetail,
  TripTrailer,
  TransitionTripDocumentResult,
} from './trip.types'
import {
  hasExactKeys,
  hasKeys,
  isBoolean,
  isEveryItem,
  isNullableString,
  isOccurrenceAttachment,
  isOneOf,
  isRecord,
  isString,
  isUnsignedInteger,
} from './tripGuards.validation'
import { hasCrewTransferForKind } from './tripTimelineCrewTransfer.validation'
import {
  hasDocumentReleaseForKind,
  hasDocumentsAddedForKind,
  hasNfeXmlDeliveryForKind,
} from './tripTimelineDocumentsAdded.validation'
import { readTolerantList, readTolerantRecord } from './tripTolerance.service'
import {
  dropMalformedDeliveryDeadline,
  isAbsentOrDeliveryDeadline,
} from './tripDeliveryDeadline.validation'

/**
 * Coluna que a listagem de notas pode não ter mandado: ausente é ausência, não resposta inválida —
 * a guarda de forma desta linha é parcial de propósito (ver `isScannedDocument`).
 */
/** Origem fechada: sigla nova na API sem tradução aqui vira ausência, nunca texto cru na tela. */
function readCargoWeightSource(row: unknown): 'estimated' | 'xml' | null {
  const value = isRecord(row) ? row.cargoWeightSource : null
  return value === 'estimated' || value === 'xml' ? value : null
}

function readNullableColumn(row: unknown, column: string): null | string {
  if (!isRecord(row)) return null
  const value = row[column]
  return isString(value) ? value : null
}

function invalid(): Error {
  return new Error(TRIP_ERROR.RESPONSE_INVALID)
}

/** `unavailable` com lista vazia é o único jeito de dizer "não sei o caminho" (spec 079/093). */
const UNAVAILABLE_ROUTE_GEOMETRY: RouteGeometry = {
  cheapestIndex: null,
  choiceReproduced: true,
  costGap: null,
  criterion: null,
  depot: null,
  fastestIndex: null,
  hasChoice: false,
  legs: [],
  frozen: false,
  options: [],
  points: [],
  selectedIndex: null,
  source: 'unavailable',
  toll: null,
}

/**
 * Spec 097: a perna do barracão. ⚠️ Corpo malformado vira `null` — "ninguém pediu barracão" —, e
 * não uma ausência anunciada: inventar aviso a partir de resposta quebrada mandaria o operador
 * cadastrar um barracão que já existe.
 */
/** ⚠️ A coordenada vem como texto, na mesma forma dos pontos do traçado — nunca número. */
function isCoordinate(value: unknown): value is Readonly<{ latitude: string; longitude: string }> {
  return isRecord(value) && isString(value.latitude) && isString(value.longitude)
}

function isGeometryDepot(value: unknown): value is RouteGeometryDepot {
  return (
    isRecord(value) &&
    (value.absence === null || isOneOf(value.absence, ROUTE_DEPOT_ABSENCES)) &&
    (value.originSource === undefined ||
      value.originSource === null ||
      isOneOf(value.originSource, DEPOT_ORIGIN_SOURCES)) &&
    /**
     * ⚠️ Tolerante à ausência, como o `origin` ao lado — e ao contrário do extrato de pedágio, onde
     * o campo é obrigatório. A diferença é deliberada: a perna do barracão já funcionava sem a
     * descrição, e exigi-la faria uma API anterior derrubar o bloco inteiro em vez de mostrá-lo sem
     * a linha nova. Quem lê usa `?? null`.
     */
    (value.description === null ||
      value.description === undefined ||
      isDepotDescription(value.description)) &&
    typeof value.leadingLegs === 'number' &&
    (value.origin === null || value.origin === undefined || isCoordinate(value.origin)) &&
    typeof value.trailingLegs === 'number'
  )
}

function isDepotDescription(value: unknown): value is DepotDescription {
  return (
    isRecord(value) &&
    isString(value.address) &&
    isString(value.legalName) &&
    isNullableString(value.phone) &&
    isString(value.tradeName)
  )
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry) => isString(entry))
}

function isTripFields(value: Record<string, unknown>): boolean {
  return (
    isString(value.companyId) &&
    isString(value.createdAt) &&
    isStringArray(value.driverNames) &&
    isString(value.id) &&
    (value.requiresMdfe === null || typeof value.requiresMdfe === 'boolean') &&
    isNullableString(value.requiresMdfeReason) &&
    isOneOf(value.status, TRIP_STATUS) &&
    isString(value.updatedAt) &&
    /** Spec 217 (RF1/D1): `null` é a viagem `awaiting_crew` que ainda não tem veículo. */
    isNullableString(value.vehicleId)
  )
}

/** O `occupancy` do item é lido por `readTripListOccupancy`, que tolera lixo; aqui só a chave é aceita. */
function isTrip(value: unknown): value is Trip {
  if (!hasKeys(value, { allowed: [...TRIP_KEYS, ...TRIP_OPTIONAL_KEYS], required: TRIP_KEYS })) {
    return false
  }

  const optional = value as { estimatedArrivalFrozenAt?: unknown; estimatedFinishAt?: unknown }

  return (
    isTripFields(value) &&
    isAbsentOrTripAmounts((value as { amounts?: unknown }).amounts) &&
    isAbsentOrNullableString(optional.estimatedArrivalFrozenAt) &&
    isAbsentOrNullableString(optional.estimatedFinishAt)
  )
}

/**
 * Opcional não é "qualquer coisa" (spec 078 D2): ausente e `null` passam — a API só calcula na
 * listagem —, mas presente com forma errada continua reprovando.
 *
 * ⚠️ Spec 153 T710: `documentsTotal`/`revenueTotal` também podem faltar **dentro** do objeto —
 * sem `trip.financials` a API redige as duas chaves e mantém `revenueSource` (que não é dinheiro,
 * é a origem do número). `hasExactKeys` reprovava a resposta inteira por causa da redação, o mesmo
 * defeito do C1/T701 na nota fiscal.
 */
function isAbsentOrTripAmounts(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (
    !hasKeys(value, {
      allowed: [...TRIP_AMOUNTS_KEYS, ...TRIP_AMOUNTS_OPTIONAL_KEYS],
      required: TRIP_AMOUNTS_KEYS,
    })
  ) {
    return false
  }

  return (
    isOptionalNullableString(value.documentsTotal) &&
    isOneOf(value.revenueSource, TRIP_REVENUE_SOURCES) &&
    isOptionalString(value.revenueTotal) &&
    /** Spec 259: gasto, lucro e margem — ausentes em API anterior e sem `trip.financials`. */
    isOptionalNullableString(value.costTotal) &&
    (value.hasGaps === undefined || typeof value.hasGaps === 'boolean') &&
    isOptionalNullableString(value.marginPercentage) &&
    isOptionalNullableString(value.marginTotal)
  )
}

/** Opcional não é "qualquer coisa": ausente passa, presente com forma errada continua reprovando. */
function isAbsentOrNullableString(value: unknown): boolean {
  return value === undefined || isNullableString(value)
}

function isDriverLine(value: unknown): value is TripDriverLine {
  if (
    !hasKeys(value, {
      allowed: [...TRIP_DRIVER_KEYS, ...TRIP_DRIVER_OPTIONAL_KEYS],
      required: TRIP_DRIVER_KEYS,
    })
  ) {
    return false
  }
  return (
    isAbsentOrNullableString(value.driverEmail) &&
    isAbsentOrNullableString(value.driverPhone) &&
    /** Spec 327: dinheiro, só com `trip.financials` — ausente é "sem permissão", `null` é "não informado". */
    isAbsentOrNullableString(value.paidAmount) &&
    isString(value.driverId) &&
    isString(value.driverName) &&
    /** Spec 156 D11: `null` para quem lê a viagem sem `fleet.read` — o nome continua. */
    isNullableString(value.driverTaxId) &&
    isUnsignedInteger(value.position) &&
    (value.role === undefined || isOneOf(value.role, TRIP_CREW_ROLES))
  )
}

function isDocumentFields(value: Record<string, unknown>): boolean {
  return (
    isString(value.createdAt) &&
    isNullableString(value.deliveredAt) &&
    (value.destinationOrigin === null ||
      isOneOf(value.destinationOrigin, TRIP_DESTINATION_ORIGINS)) &&
    isNullableString(value.freightCalculationId) &&
    isString(value.id) &&
    isNullableString(value.loadedAt) &&
    isNullableString(value.nfeDocumentId) &&
    isNullableString(value.releasedAt) &&
    isNullableString(value.returnedAt) &&
    isNullableString(value.returnReason) &&
    isNullableString(value.separatedAt) &&
    isOneOf(value.separationStatus, TRIP_DOCUMENT_SEPARATION_STATUS) &&
    isNullableString(value.stopId) &&
    isString(value.tripId) &&
    isString(value.updatedAt)
  )
}

function isDocument(value: unknown): value is TripDocument {
  if (!hasExactKeys(value, TRIP_DOCUMENT_KEYS)) return false
  return isDocumentFields(value)
}

function isDocumentDetail(value: unknown): value is TripDocumentDetail {
  if (
    !hasKeys(value, {
      allowed: [...TRIP_DOCUMENT_DETAIL_KEYS, ...TRIP_DOCUMENT_DETAIL_OPTIONAL_KEYS],
      required: TRIP_DOCUMENT_DETAIL_KEYS,
    })
  ) {
    return false
  }
  return (
    isDocumentFields(value) &&
    isBoolean(value.cteAuthorized) &&
    isString(value.fiscalStatus) &&
    /** Spec 164 T15: ausente é API anterior ao marcador; presente tem de ser booleano. */
    (value.openOccurrenceCase === undefined || isBoolean(value.openOccurrenceCase)) &&
    /** Spec 223: ausente é API anterior ao campo; presente tem de ser booleano. */
    (value.proofPending === undefined || isBoolean(value.proofPending)) &&
    /** Spec 321 D4d: ausente é API anterior ao campo; presente tem de ser booleano. */
    (value.canhotoRetained === undefined || isBoolean(value.canhotoRetained)) &&
    /** Spec 185 T6.1: mesma tolerância — ausente é API anterior ao campo (spec 078 D2). */
    (value.leavesBehindOnDispatch === undefined || isBoolean(value.leavesBehindOnDispatch)) &&
    /** Spec 176: ausente é API anterior à feature; presente segue a mesma regra de dinheiro/rótulo. */
    (value.volumeCount === undefined ||
      value.volumeCount === null ||
      (typeof value.volumeCount === 'number' &&
        Number.isFinite(value.volumeCount) &&
        value.volumeCount >= 0)) &&
    isAbsentOrNullableString(value.cargoGrossWeight) &&
    (value.cargoWeightSource === undefined ||
      value.cargoWeightSource === null ||
      value.cargoWeightSource === 'xml' ||
      value.cargoWeightSource === 'estimated') &&
    isAbsentOrNullableString(value.freightAmount) &&
    isAbsentOrNullableString(value.freightRuleName) &&
    (value.freightSource === undefined ||
      isOneOf(value.freightSource, TRIP_DOCUMENT_FREIGHT_SOURCES)) &&
    /** Spec 236: ausente é API anterior; `null` é sem prazo; presente tem de ter o formato exato do estado. */
    isAbsentOrDeliveryDeadline(value.deliveryDeadline)
  )
}

/**
 * Spec 185 T6.1: cópia por valor de `TryAutoDispatchTripResult` — `details` só existe em
 * `TRIP_HAS_UNSCHEDULED_STOPS`, nunca em `TRIP_HAS_NO_ROUTE` (a API não manda o campo ali).
 */
function isAutoDispatchOutcome(value: unknown): value is AutoDispatchOutcome {
  if (!isRecord(value)) return false
  if (value.outcome === 'dispatched') return hasExactKeys(value, ['outcome'])
  if (value.outcome !== 'blocked') return false
  if (!hasKeys(value, { allowed: ['code', 'details', 'outcome'], required: ['code', 'outcome'] })) {
    return false
  }
  if (!isOneOf(value.code, TRIP_DISPATCH_BLOCKED_CODES)) return false
  return (
    value.details === undefined ||
    (isRecord(value.details) && isEveryItem(value.details.stopIds, isString))
  )
}

function isHolidayReason(
  value: unknown,
): value is Readonly<{ scope: string; origin: string; name: string }> {
  return isRecord(value) && isString(value.scope) && isString(value.origin) && isString(value.name)
}

export function isHolidayWarning(value: unknown): value is Readonly<{
  date: string
  cityIbgeCode: number
  cityName?: string
  reasons: readonly Readonly<{ scope: string; origin: string; name: string }>[]
}> {
  return (
    isRecord(value) &&
    isString(value.date) &&
    typeof value.cityIbgeCode === 'number' &&
    (value.cityName === undefined || isString(value.cityName)) &&
    Array.isArray(value.reasons) &&
    value.reasons.every(isHolidayReason)
  )
}

function isStopDetail(value: unknown): value is TripStopDetail {
  if (
    !hasKeys(value, {
      allowed: [...TRIP_STOP_KEYS, ...TRIP_STOP_OPTIONAL_KEYS],
      required: TRIP_STOP_KEYS,
    })
  ) {
    return false
  }
  return (
    isString(value.addressKey) &&
    isNullableString(value.arrivedAt) &&
    isNullableString(value.completedAt) &&
    isNullableString(value.deliveryWindowEnd) &&
    isNullableString(value.deliveryWindowStart) &&
    isEveryItem(value.documents, isDocumentDetail) &&
    isString(value.id) &&
    isString(value.label) &&
    isUnsignedInteger(value.sequence) &&
    (value.hasOpenOccurrence === undefined || isBoolean(value.hasOpenOccurrence)) &&
    (value.holidayWarnings === undefined ||
      (Array.isArray(value.holidayWarnings) && value.holidayWarnings.every(isHolidayWarning)))
  )
}

function isDetail(value: unknown): value is TripDetail {
  if (
    !hasKeys(value, {
      allowed: [...TRIP_DETAIL_KEYS, ...TRIP_DETAIL_OPTIONAL_KEYS],
      required: TRIP_DETAIL_KEYS,
    })
  ) {
    return false
  }
  return (
    isTripFields(value) &&
    isAbsentOrTripAmounts((value as { amounts?: unknown }).amounts) &&
    /** Spec 156 T8d: opcional (spec 078 D2), mas presente com tipo errado continua reprovando. */
    isAbsentOrNullableString((value as { closeReason?: unknown }).closeReason) &&
    isAbsentOrNullableString((value as { closedAt?: unknown }).closedAt) &&
    isAbsentOrNullableString((value as { closedByName?: unknown }).closedByName) &&
    ((value as { cargoLayoutId?: unknown }).cargoLayoutId === undefined ||
      isNullableString((value as { cargoLayoutId?: unknown }).cargoLayoutId)) &&
    isEveryItem(value.documents, isDocumentDetail) &&
    isEveryItem(value.drivers, isDriverLine) &&
    /** Opcional não é "qualquer coisa": presente com forma errada continua reprovando (D2). */
    (value.cargoWeight === undefined ||
      value.cargoWeight === null ||
      isCargoWeight(value.cargoWeight)) &&
    (value.occupancy === undefined || value.occupancy === null || isOccupancy(value.occupancy)) &&
    (value.cargoLayoutState === undefined || isCargoLayoutState(value.cargoLayoutState)) &&
    (value.capacityUnknownReason === undefined ||
      value.capacityUnknownReason === null ||
      isOneOf(value.capacityUnknownReason, CAPACITY_UNKNOWN_REASONS)) &&
    (value.capacityUnknownVehicleId === undefined ||
      value.capacityUnknownVehicleId === null ||
      isString(value.capacityUnknownVehicleId)) &&
    (value.trailer === undefined || value.trailer === null || isTrailer(value.trailer)) &&
    /** Spec 323: opcional, mas presente com valor fora do vocabulário reprova (D2). */
    (value.stopOrderSource === undefined || isOneOf(value.stopOrderSource, STOP_ORDER_SOURCES)) &&
    (value.stopOrderErrorCode === undefined ||
      value.stopOrderErrorCode === null ||
      isOneOf(value.stopOrderErrorCode, STOP_ORDER_ERROR_CODES)) &&
    isEveryItem(value.stops, isStopDetail)
  )
}

function readTolerantDocumentDetail(value: unknown): TripDocumentDetail | undefined {
  return readTolerantRecord(dropMalformedDeliveryDeadline(value), {
    allowed: [...TRIP_DOCUMENT_DETAIL_KEYS, ...TRIP_DOCUMENT_DETAIL_OPTIONAL_KEYS],
    guard: isDocumentDetail,
    required: TRIP_DOCUMENT_DETAIL_KEYS,
  })
}

function readTolerantStopDetail(value: unknown): TripStopDetail | undefined {
  if (!isRecord(value)) return undefined
  const documents = readTolerantList(value.documents, readTolerantDocumentDetail)
  if (documents === undefined) return undefined
  return readTolerantRecord(
    { ...value, documents },
    {
      allowed: [...TRIP_STOP_KEYS, ...TRIP_STOP_OPTIONAL_KEYS],
      guard: isStopDetail,
      required: TRIP_STOP_KEYS,
    },
  )
}

function readTolerantDriverLine(value: unknown): TripDriverLine | undefined {
  return readTolerantRecord(value, {
    allowed: [...TRIP_DRIVER_KEYS, ...TRIP_DRIVER_OPTIONAL_KEYS],
    guard: isDriverLine,
    required: TRIP_DRIVER_KEYS,
  })
}

/**
 * O detalhe da viagem não cai por causa de um refinamento: chave nova da API e campo opcional com
 * forma errada (planta, ocupação, carreta, rótulos de nota) são descartados, e a viagem abre sem eles.
 * Os campos da própria viagem e as listas de notas, motoristas e paradas seguem obrigatórios.
 */
function readTolerantDetail(value: unknown): TripDetail | undefined {
  if (!isRecord(value)) return undefined
  const documents = readTolerantList(value.documents, readTolerantDocumentDetail)
  const drivers = readTolerantList(value.drivers, readTolerantDriverLine)
  const stops = readTolerantList(value.stops, readTolerantStopDetail)
  if (documents === undefined || drivers === undefined || stops === undefined) return undefined
  return readTolerantRecord(
    { ...value, documents, drivers, stops },
    {
      allowed: [...TRIP_DETAIL_KEYS, ...TRIP_DETAIL_OPTIONAL_KEYS],
      guard: isDetail,
      required: TRIP_DETAIL_KEYS,
    },
  )
}

/** Spec 145 D10: chave exata e status fechado — estado estranho reprova, não vira "pendente". */
function isCargoLayoutState(value: unknown): value is TripCargoLayoutState {
  if (!hasExactKeys(value, TRIP_CARGO_LAYOUT_STATE_KEYS)) return false
  return (
    isNullableString(value.computedAt) &&
    isNullableString(value.errorCode) &&
    typeof value.stale === 'boolean' &&
    isOneOf(value.status, CARGO_LAYOUT_STATUSES) &&
    typeof value.truncated === 'boolean'
  )
}

/** Spec 147 D3/RF5: só o mínimo para identificar a carreta — não a ficha inteira do veículo. */
function isTrailer(value: unknown): value is TripTrailer {
  if (!hasExactKeys(value, TRIP_TRAILER_KEYS)) return false
  return isString(value.bodyType) && isString(value.id) && isString(value.plate)
}

function isStopAddressComponents(value: unknown): value is StopAddressComponents {
  if (!hasExactKeys(value, STOP_ADDRESS_COMPONENTS_KEYS)) return false
  return (
    isNullableString(value.cityCode) &&
    isNullableString(value.number) &&
    isNullableString(value.postalCode)
  )
}

function isDeliveryAddressOverride(value: unknown): value is DeliveryAddressOverride {
  if (!hasExactKeys(value, DELIVERY_ADDRESS_OVERRIDE_KEYS)) return false
  return (
    isString(value.actorUserId) &&
    isString(value.createdAt) &&
    isString(value.id) &&
    isStopAddressComponents(value.newAddress) &&
    isString(value.newLabel) &&
    isStopAddressComponents(value.previousAddress) &&
    isString(value.previousLabel) &&
    isString(value.reason) &&
    isString(value.requestedBy) &&
    isString(value.tripDocumentId)
  )
}

function isTripStatusResult(value: unknown): value is Readonly<{ tripStatus: TripStatus }> {
  return hasExactKeys(value, TRIP_STATUS_RESULT_KEYS) && isOneOf(value.tripStatus, TRIP_STATUS)
}

/** Spec 156 T5: `POST .../confirm-load` e `POST .../start-route` — nenhum recurso nasce ali. */
function isFieldTripStepResult(value: unknown): value is FieldTripStepResult {
  return (
    hasExactKeys(value, FIELD_TRIP_STEP_RESULT_KEYS) &&
    isBoolean(value.changed) &&
    isOneOf(value.status, TRIP_STATUS)
  )
}

/** Spec 156 T5: `POST .../arrive` e `POST .../occurrences` — o id do recurso criado. */
function isFieldReportIdResult(value: unknown): value is FieldReportIdResult {
  return hasExactKeys(value, FIELD_REPORT_ID_RESULT_KEYS) && isString(value.id)
}

/** Spec 156 T6/T12: `POST .../field-delivery` — comprovante gravado na mesma transação. */
function isReportFieldDeliveryResult(value: unknown): value is ReportFieldDeliveryResult {
  return (
    hasExactKeys(value, REPORT_FIELD_DELIVERY_RESULT_KEYS) &&
    isBoolean(value.alreadySettled) &&
    isString(value.id) &&
    isString(value.proofId) &&
    isBoolean(value.stopCompleted) &&
    isBoolean(value.tripCompleted)
  )
}

function isTransitionResult(value: unknown): value is TransitionTripDocumentResult {
  if (
    !hasKeys(value, {
      allowed: [...TRANSITION_RESULT_KEYS, ...TRANSITION_RESULT_OPTIONAL_KEYS],
      required: TRANSITION_RESULT_KEYS,
    })
  ) {
    return false
  }
  return (
    isDocument(value.document) &&
    isOneOf(value.tripStatus, TRIP_STATUS) &&
    (value.autoDispatch === undefined || isAutoDispatchOutcome(value.autoDispatch))
  )
}

/** Cada `outcome` carrega chaves diferentes (`blocked` ganha `reason`) — checar só o que toda
 * variante tem em comum é o suficiente aqui; a tela lê o `reason` quando ele existe. */
function isBatchItemResult(value: unknown): value is TripDocumentBatchItemResult {
  return (
    isRecord(value) &&
    isString(value.documentId) &&
    isOneOf(value.outcome, TRIP_BATCH_ITEM_OUTCOME) &&
    (value.reason === undefined || isString(value.reason))
  )
}

function isBatchStatusResult(value: unknown): value is BatchStatusResult {
  if (
    !hasKeys(value, {
      allowed: [...BATCH_STATUS_RESULT_KEYS, ...BATCH_STATUS_RESULT_OPTIONAL_KEYS],
      required: BATCH_STATUS_RESULT_KEYS,
    })
  ) {
    return false
  }
  return (
    isEveryItem(value.items, isBatchItemResult) &&
    isOneOf(value.tripStatus, TRIP_STATUS) &&
    (value.autoDispatch === undefined || isAutoDispatchOutcome(value.autoDispatch))
  )
}

/**
 * Guarda parcial de propósito: a linha vem da rota de outro módulo, e exigir chave exata faria a
 * tela do separador parar toda vez que a listagem de notas ganhasse uma coluna.
 */
function isScannedDocument(value: unknown): value is ScannedNfeDocument {
  return (
    isRecord(value) &&
    isString(value.accessKey) &&
    isString(value.emitterName) &&
    isString(value.id) &&
    isString(value.issuedAt) &&
    isString(value.number) &&
    isString(value.recipientName) &&
    isString(value.series) &&
    isOneOf(value.status, SCANNED_NFE_STATUS) &&
    /** Spec 153 D10: sem `trip.financials` a chave some do corpo — ausente é resposta, não malformação. */
    isOptionalString(value.totalAmount)
  )
}

const EXPECTED_DOCUMENTS = ['blocked', 'cte', 'nfse', 'no_profile'] as const

/** Documento fora do vocabulário vira `null`: é o mesmo que "não se decidiu", e não um chute. */
function readExpectedDocument(value: unknown): TripDocumentReadiness['expectedDocument'] {
  return isOneOf(value, EXPECTED_DOCUMENTS) ? value : null
}

function toDocumentReadiness(value: unknown): TripDocumentReadiness {
  if (
    !isRecord(value) ||
    !isString(value.tripDocumentId) ||
    !isOneOf(value.reason, TRIP_DOCUMENT_READINESS_REASONS)
  ) {
    throw invalid()
  }

  return {
    cteAccessKey: isString(value.cteAccessKey) ? value.cteAccessKey : null,
    cteFiscalDocumentId: isString(value.cteFiscalDocumentId) ? value.cteFiscalDocumentId : null,
    expectedDocument: readExpectedDocument(value.expectedDocument),
    nfeDocumentId: isString(value.nfeDocumentId) ? value.nfeDocumentId : null,
    nfseProfileId: isString(value.nfseProfileId) ? value.nfseProfileId : null,
    reason: value.reason,
    rejectionCode: isString(value.rejectionCode) ? value.rejectionCode : null,
    rejectionMessage: isString(value.rejectionMessage) ? value.rejectionMessage : null,
    tripDocumentId: value.tripDocumentId,
  }
}

export function createTripResponseAdapters() {
  function tripFromApi(input: unknown): Trip {
    if (!isTrip(input)) throw invalid()
    /** Spec 259: o `occupancy` do item vira `occupancySummary` — o detalhe usa o mesmo nome com outra forma. */
    const { occupancy: rawOccupancy, ...trip } = input as Trip & { occupancy?: unknown }
    const occupancySummary = readTripListOccupancy(rawOccupancy)
    return occupancySummary === undefined ? trip : { ...trip, occupancySummary }
  }

  return {
    /**
     * Resposta de API é entrada não confiável (`security.md` §3), e esta decide se um botão de
     * emissão fiscal aparece: motivo fora do vocabulário tem de virar recusa, nunca `undefined`
     * atravessando até a tela dizer que está tudo pronto.
     */
    tripFiscalReadinessFromApi(input: unknown): TripFiscalReadiness {
      if (
        !isRecord(input) ||
        !Array.isArray(input.documents) ||
        typeof input.manifestableCount !== 'number' ||
        typeof input.nfseCount !== 'number' ||
        typeof input.readyCount !== 'number' ||
        typeof input.totalCount !== 'number' ||
        !isOneOf(input.state, TRIP_FISCAL_READINESS_STATES)
      ) {
        throw invalid()
      }

      return {
        documents: input.documents.map(toDocumentReadiness),
        manifestableCount: input.manifestableCount,
        nfseCount: input.nfseCount,
        readyCount: input.readyCount,
        state: input.state,
        totalCount: input.totalCount,
      }
    },
    tripMdfeRequirementFromApi(input: unknown): TripMdfeRequirement {
      if (
        !isRecord(input) ||
        typeof input.effectiveRequiresMdfe !== 'boolean' ||
        typeof input.manifestableCount !== 'number' ||
        !isNullableString(input.reason) ||
        !(input.requiresMdfe === null || typeof input.requiresMdfe === 'boolean')
      ) {
        throw invalid()
      }

      return {
        effectiveRequiresMdfe: input.effectiveRequiresMdfe,
        manifestableCount: input.manifestableCount,
        reason: input.reason,
        requiresMdfe: input.requiresMdfe,
      }
    },
    tripCteBatchResultFromApi(input: unknown): TripCteBatchResult {
      if (!isRecord(input) || !isString(input.batchId) || typeof input.documentCount !== 'number') {
        throw invalid()
      }

      return { batchId: input.batchId, documentCount: input.documentCount }
    },
    tripDetailFromApi(input: unknown): TripDetail {
      const detail = readTolerantDetail(input)
      if (detail === undefined) throw invalid()
      return detail
    },
    tripDocumentFromApi(input: unknown): TripDocument {
      if (!isDocument(input)) throw invalid()
      return input
    },
    /** Ausência é resposta, não falha: chave que a empresa não tem devolve página vazia. */
    scannedNfeDocumentFromApi(input: unknown): null | ScannedNfeDocument {
      if (!isRecord(input) || !Array.isArray(input.data)) throw invalid()
      const rows: readonly unknown[] = input.data
      const [row] = rows
      if (row === undefined) return null
      if (!isScannedDocument(row)) throw invalid()
      return {
        accessKey: row.accessKey,
        emitterName: row.emitterName,
        id: row.id,
        issuedAt: row.issuedAt,
        number: row.number,
        recipientName: row.recipientName,
        recipientAddress: readNullableColumn(row, 'recipientAddress'),
        recipientPostalCode: readNullableColumn(row, 'recipientPostalCode'),
        recipientPhone: readNullableColumn(row, 'recipientPhone'),
        cargoGrossWeight: readNullableColumn(row, 'cargoGrossWeight'),
        freightAmount: readNullableColumn(row, 'freightAmount'),
        freightRuleName: readNullableColumn(row, 'freightRuleName'),
        cargoWeightSource: readCargoWeightSource(row),
        recipientAddressNumber: readNullableColumn(row, 'recipientAddressNumber'),
        recipientLatitude: readNullableColumn(row, 'recipientLatitude'),
        recipientLongitude: readNullableColumn(row, 'recipientLongitude'),
        recipientLocationPrecision: readNullableColumn(row, 'recipientLocationPrecision'),
        recipientCity: readNullableColumn(row, 'recipientCity'),
        recipientCityCode: readNullableColumn(row, 'recipientCityCode'),
        recipientState: readNullableColumn(row, 'recipientState'),
        series: row.series,
        status: row.status,
        totalAmount: readNullableColumn(row, 'totalAmount'),
        tripId: isString((row as Record<string, unknown>).tripId)
          ? ((row as Record<string, unknown>).tripId as string)
          : null,
      }
    },
    /**
     * A montagem por faixa lê a página inteira, não uma nota. Linha que não casa a forma esperada é
     * **descartada**, nunca derruba a página: a faixa que o operador digitou continua resolvendo com
     * o que veio bem-formado, e uma coluna nova na listagem de notas não pode travar a viagem.
     */
    /**
     * O que a tela precisa saber do lote é o que **entrou** e o que ficou de fora. A linha pulada
     * com forma estranha é descartada em vez de derrubar a resposta: a viagem já foi criada do
     * outro lado, e reprovar o corpo inteiro esconderia isso de quem acabou de vincular.
     */
    linkTripDocumentsBatchResultFromApi(input: unknown): LinkTripDocumentsBatchResult {
      if (
        !isRecord(input) ||
        !Array.isArray(input.linked) ||
        !isOneOf(input.tripStatus, TRIP_STATUS)
      )
        throw invalid()
      const skippedRows: readonly unknown[] = Array.isArray(input.skipped) ? input.skipped : []
      return {
        linked: input.linked.filter(isDocument),
        skipped: skippedRows.flatMap((row) =>
          isRecord(row) && isString(row.nfeDocumentId) && isString(row.reason)
            ? [{ nfeDocumentId: row.nfeDocumentId, reason: row.reason as 'already_linked' }]
            : [],
        ),
        tripStatus: input.tripStatus,
      }
    },
    tripCandidateDocumentPageFromApi(input: unknown): TripCandidateDocumentPage {
      if (!isRecord(input) || !Array.isArray(input.data)) throw invalid()
      const rows: readonly unknown[] = input.data
      return {
        items: rows.flatMap((row) =>
          isScannedDocument(row) && isRecord(row)
            ? [
                {
                  accessKey: row.accessKey,
                  emitterName: row.emitterName,
                  id: row.id,
                  issuedAt: row.issuedAt,
                  number: row.number,
                  recipientName: row.recipientName,
                  recipientAddress: readNullableColumn(row, 'recipientAddress'),
                  recipientPostalCode: readNullableColumn(row, 'recipientPostalCode'),
                  recipientPhone: readNullableColumn(row, 'recipientPhone'),
                  cargoGrossWeight: readNullableColumn(row, 'cargoGrossWeight'),
                  freightAmount: readNullableColumn(row, 'freightAmount'),
                  freightRuleName: readNullableColumn(row, 'freightRuleName'),
                  cargoWeightSource: readCargoWeightSource(row),
                  recipientAddressNumber: readNullableColumn(row, 'recipientAddressNumber'),
                  recipientLatitude: readNullableColumn(row, 'recipientLatitude'),
                  recipientLongitude: readNullableColumn(row, 'recipientLongitude'),
                  recipientLocationPrecision: readNullableColumn(row, 'recipientLocationPrecision'),
                  recipientCity: readNullableColumn(row, 'recipientCity'),
                  recipientCityCode: readNullableColumn(row, 'recipientCityCode'),
                  recipientState: readNullableColumn(row, 'recipientState'),
                  series: row.series,
                  status: row.status,
                  totalAmount: readNullableColumn(row, 'totalAmount'),
                  tripId: isString((row as Record<string, unknown>).tripId)
                    ? ((row as Record<string, unknown>).tripId as string)
                    : null,
                },
              ]
            : [],
        ),
        nextCursor:
          isRecord(input.page) && isString(input.page.nextCursor) ? input.page.nextCursor : null,
      }
    },
    deliveryAddressHistoryFromApi(input: unknown): readonly DeliveryAddressOverride[] {
      if (!isRecord(input) || !isEveryItem(input.data, isDeliveryAddressOverride)) throw invalid()
      return input.data
    },
    deliveryAddressOverrideFromApi(input: unknown): DeliveryAddressOverride {
      if (!isDeliveryAddressOverride(input)) throw invalid()
      return input
    },
    batchStatusResultFromApi(input: unknown): BatchStatusResult {
      if (!isBatchStatusResult(input)) throw invalid()
      return input
    },
    cancelTripResultFromApi(input: unknown): CancelTripResult {
      if (!isTripStatusResult(input)) throw invalid()
      return { tripStatus: input.tripStatus }
    },
    dispatchTripResultFromApi(input: unknown): DispatchTripResult {
      if (!isTripStatusResult(input)) throw invalid()
      return { tripStatus: input.tripStatus }
    },
    fieldReportIdResultFromApi(input: unknown): FieldReportIdResult {
      if (!isFieldReportIdResult(input)) throw invalid()
      return { id: input.id }
    },
    reportFieldDeliveryResultFromApi(input: unknown): ReportFieldDeliveryResult {
      if (!isReportFieldDeliveryResult(input)) throw invalid()
      return {
        alreadySettled: input.alreadySettled,
        id: input.id,
        proofId: input.proofId,
        stopCompleted: input.stopCompleted,
        tripCompleted: input.tripCompleted,
      }
    },
    fieldTripStepResultFromApi(input: unknown): FieldTripStepResult {
      if (!isFieldTripStepResult(input)) throw invalid()
      return { changed: input.changed, status: input.status }
    },
    planTripRouteResultFromApi(input: unknown): PlanTripRouteResult {
      if (!isTripStatusResult(input)) throw invalid()
      return { tripStatus: input.tripStatus }
    },
    autoOrderTripStopsResultFromApi(input: unknown): AutoOrderTripStopsResult {
      if (
        !isRecord(input) ||
        !isOneOf(input.status, AUTO_ORDER_STOPS_STATUSES) ||
        typeof input.excludedStopCount !== 'number' ||
        !(input.errorCode === null || isOneOf(input.errorCode, STOP_ORDER_ERROR_CODES))
      ) {
        throw invalid()
      }
      return {
        errorCode: input.errorCode,
        excludedStopCount: input.excludedStopCount,
        status: input.status,
      }
    },
    reorderTripStopsResultFromApi(input: unknown): ReorderTripStopsResult {
      if (!isRecord(input) || !isOneOf(input.tripStatus, TRIP_STATUS)) throw invalid()
      return { tripStatus: input.tripStatus }
    },
    /**
     * ⚠️ A URL vem assinada e **expira**. A validação confere que ela é string, não que ela ainda
     * vale: quem guardar o valor e reusá-lo depois mostra imagem quebrada, e é por isso que o
     * componente a consome direto da consulta.
     */
    deliveryProofsFromApi(input: unknown): readonly DeliveryProof[] {
      if (!Array.isArray(input)) throw invalid()
      /** Spec 193 T3.1: o item estranho sai sozinho — derrubar a lista apagava o comprovante todo. */
      return input.flatMap((item: unknown): readonly DeliveryProof[] => {
        if (!isRecord(item)) return []
        /** Spec 344 RF5: o alerta malformado sai sozinho, o comprovante fica. */
        const proof = withoutMalformedCanhotoMismatch(item)
        return isDeliveryProof(proof) ? [proof] : []
      })
    },
    /**
     * Spec 222 RF-A1: o item da rota da viagem é o comprovante de uma nota **mais** o `documentId`.
     * `isDeliveryProof` recusa chave desconhecida, então o id sai antes da conferência e volta
     * depois; item sem ele, ou estranho, sai sozinho como na lista de uma nota.
     */
    tripDeliveryProofsFromApi(input: unknown): readonly TripDeliveryProof[] {
      if (!Array.isArray(input)) throw invalid()
      return input.flatMap((item: unknown): readonly TripDeliveryProof[] => {
        if (!isRecord(item) || !isString(item.documentId) || item.documentId === '') return []
        const { documentId, ...rest } = item
        const proof = withoutMalformedCanhotoMismatch(rest)
        return isDeliveryProof(proof) ? [{ ...proof, documentId }] : []
      })
    },
    /**
     * ⚠️ Corpo estranho vira **`unavailable`**, nunca exceção: o mapa é enfeite operacional, e uma
     * validação que estoura derrubaria a tela da viagem por causa da linha da estrada.
     */
    /**
     * ⚠️ Aqui a validação **estoura**, ao contrário do mapa: a prévia é o que responde "cabe?", e
     * desenhar um baú a partir de corpo estranho afirmaria espaço que ninguém apurou.
     */
    tripCargoPreviewFromApi(input: unknown): TripCargoPreview {
      if (!isRecord(input)) throw invalid()
      const {
        capacityUnknownReason,
        capacityUnknownVehicleId,
        cargoLayout,
        cargoWeight,
        layoutId,
        occupancy,
        state,
        weightConcentration,
      } = input
      /** ⚠️ Spec 145 D17: a prévia não confere chaves, então só a forma de `layoutId`/`state` reprova. */
      if (layoutId !== undefined && !isString(layoutId)) throw invalid()
      if (state !== undefined && !isCargoLayoutState(state)) throw invalid()
      const layoutOk =
        cargoLayout === null || cargoLayout === undefined || isCargoLayout(cargoLayout)
      const weightOk =
        cargoWeight === null || cargoWeight === undefined || isCargoWeight(cargoWeight)
      const occupancyOk = occupancy === null || occupancy === undefined || isOccupancy(occupancy)
      const capacityUnknownReasonOk =
        capacityUnknownReason === null ||
        capacityUnknownReason === undefined ||
        isOneOf(capacityUnknownReason, CAPACITY_UNKNOWN_REASONS)
      /** T18 (revisão, item 10): opcional, nasce ausente enquanto a API não a servir. */
      const capacityUnknownVehicleIdOk =
        capacityUnknownVehicleId === null ||
        capacityUnknownVehicleId === undefined ||
        isString(capacityUnknownVehicleId)
      const concentrationOk =
        weightConcentration === null ||
        weightConcentration === undefined ||
        isWeightConcentration(weightConcentration)
      if (
        !layoutOk ||
        !weightOk ||
        !occupancyOk ||
        !capacityUnknownReasonOk ||
        !capacityUnknownVehicleIdOk ||
        !concentrationOk
      ) {
        throw invalid()
      }
      return {
        cargoLayout: (cargoLayout ?? null) as TripCargoLayout | null,
        capacityUnknownReason: capacityUnknownReason ?? null,
        capacityUnknownVehicleId: capacityUnknownVehicleId ?? null,
        cargoWeight: (cargoWeight ?? null) as TripCargoWeight | null,
        occupancy: (occupancy ?? null) as TripOccupancy | null,
        weightConcentration: weightConcentration ?? null,
        ...(layoutId === undefined ? {} : { layoutId }),
        ...(state === undefined ? {} : { state }),
      }
    },
    /** Spec 145 T11: chave exata, `state` e planta pelos mesmos validadores da prévia. */
    tripCargoLayoutPollFromApi(input: unknown): TripCargoLayoutPoll {
      if (!hasExactKeys(input, TRIP_CARGO_LAYOUT_POLL_KEYS)) throw invalid()
      const { cargoLayout, layoutId, state } = input
      if (!isString(layoutId) || !isCargoLayoutState(state)) throw invalid()
      if (cargoLayout !== null && !isCargoLayout(cargoLayout)) throw invalid()
      return { cargoLayout: cargoLayout as TripCargoLayout | null, layoutId, state }
    },
    routeGeometryFromApi(input: unknown): RouteGeometry {
      if (!isRecord(input) || !isOneOf(input.source, ROUTE_GEOMETRY_SOURCES)) {
        return UNAVAILABLE_ROUTE_GEOMETRY
      }
      const points = Array.isArray(input.points) ? input.points : []
      if (!points.every(isGeometryPoint)) {
        return UNAVAILABLE_ROUTE_GEOMETRY
      }
      /**
       * ⚠️ Trecho estranho zera **só os trechos**, não a linha: a estrada continua desenhável, e o
       * que se perde é o tempo — que some da tela em vez de virar palpite. Devolver `unavailable`
       * aqui apagaria um desenho bom por causa de um número ruim.
       */
      const legs = Array.isArray(input.legs) ? input.legs : []
      /**
       * ⚠️ Pedágio estranho zera **só o pedágio**, pelo mesmo motivo do trecho: a linha e o tempo
       * continuam valendo, e é melhor a tela dizer "não calculei" do que esconder o mapa inteiro.
       */
      /**
       * Spec 096 T1: as alternativas, mais o ranking de `rankRouteOptions` (T2). Opção estranha
       * zera **só as opções** — a linha, o tempo e o pedágio da principal continuam valendo, e a
       * tela simplesmente deixa de oferecer seletor (o mesmo comportamento de rota única, D2).
       */
      const rawOptions: readonly unknown[] = Array.isArray(input.options) ? input.options : []
      const options = rawOptions.every(isGeometryOption) ? rawOptions.map(toGeometryOption) : []
      return {
        cheapestIndex: isNullableNumber(input.cheapestIndex) ? input.cheapestIndex : null,
        /**
         * ⚠️ Spec 153 D3: chave **ausente** (`/route-geometry` avulso, sem viagem) e `false`
         * gravado (assinatura não reproduzida) são coisas diferentes — a primeira não se aplica, a
         * segunda é o aviso "escolha não reproduzida". Colapsar as duas em `=== true` apagava a
         * distinção que o detalhe (T405) precisa para decidir se mostra o aviso.
         */
        ...(typeof input.choiceReproduced === 'boolean'
          ? { choiceReproduced: input.choiceReproduced }
          : {}),
        criterion: isOneOf(input.criterion, ROUTE_CHOICE_CRITERIA) ? input.criterion : null,
        depot: isGeometryDepot(input.depot) ? input.depot : null,
        distanceMeters: isNullableNumber(input.distanceMeters) ? input.distanceMeters : null,
        durationSeconds: isNullableNumber(input.durationSeconds) ? input.durationSeconds : null,
        costGap: isOneOf(input.costGap, ROUTE_COST_GAPS) ? input.costGap : null,
        fastestIndex: isNullableNumber(input.fastestIndex) ? input.fastestIndex : null,
        frozen: input.frozen === true,
        hasChoice: input.hasChoice === true,
        legs: legs.every(isGeometryLeg) ? legs : [],
        options,
        points,
        returnDistanceMeters: isNullableNumber(input.returnDistanceMeters)
          ? input.returnDistanceMeters
          : null,
        selectedIndex: readOptionIndex({ index: input.selectedIndex, optionCount: options.length }),
        signature: isNullableString(input.signature) ? input.signature : null,
        source: input.source,
        toll: isGeometryToll(input.toll) ? input.toll : null,
      }
    },
    occurrenceTypesFromApi(input: unknown): readonly OccurrenceType[] {
      if (!Array.isArray(input) || !input.every(isOccurrenceType)) throw invalid()
      return input.map(toOccurrenceType)
    },
    occurrenceTypeFromApi(input: unknown): OccurrenceType {
      if (!isOccurrenceType(input)) throw invalid()
      return toOccurrenceType(input)
    },
    occurrencesFromApi(input: unknown): readonly TripOccurrence[] {
      if (!Array.isArray(input) || !input.every(isTripOccurrence)) throw invalid()
      return input
    },
    tripOccurrenceFromApi(input: unknown): TripOccurrence {
      if (!isTripOccurrence(input)) throw invalid()
      return input
    },
    /**
     * Spec 158 T7: `GET /trips/:id/timeline` — `{ items, nextCursor }` direto sob `data`.
     *
     * Spec 206 T0.3 (D12): `kind` que o bundle não conhece é item de uma API mais nova, e o painel
     * publica **antes** dela (ADR-0081 §9). Por isso o item desconhecido é **descartado**, não recusa a
     * página: recusando, o primeiro `stop.departed` gravado deixaria a linha do tempo da viagem em
     * branco. O `nextCursor` é preservado mesmo quando a página inteira é descartada, senão "carregar
     * mais" pararia e o histórico antigo ficaria inalcançável. Forma continua sendo recusada — item que
     * não é objeto, `kind` que não é texto e chave a mais reprovam a página como sempre.
     */
    tripTimelineFromApi(input: unknown): TripTimelinePage {
      if (!isRecord(input) || !Array.isArray(input.items) || !isNullableString(input.nextCursor)) {
        throw invalid()
      }
      const items = input.items.filter((item) => !hasUnknownTimelineKind(item))
      if (!items.every(isTimelineItem)) throw invalid()
      return { items: items.map(withOccurrenceCancellation), nextCursor: input.nextCursor }
    },
    /** Spec 156 T9: `GET /trips/occurrence-types/field` — o catálogo do lote de ocorrência. */
    fieldOccurrenceTypesFromApi(input: unknown): readonly FieldOccurrenceType[] {
      if (!Array.isArray(input) || !input.every(isFieldOccurrenceType)) throw invalid()
      return input
    },
    /** Spec 156 T7.3/T9: `POST .../field-occurrences` — na ordem do pedido, nunca `null`. */
    fieldOccurrenceBatchResultFromApi(
      input: unknown,
    ): readonly Readonly<{ documentId: string; existingOccurrenceId?: string; id: string }>[] {
      if (!isRecord(input) || !Array.isArray(input.items)) throw invalid()
      if (
        !input.items.every(
          (
            item,
          ): item is Readonly<{ documentId: string; existingOccurrenceId?: string; id: string }> =>
            hasKeys(item, {
              allowed: ['documentId', 'existingOccurrenceId', 'id'],
              required: ['documentId', 'id'],
            }) &&
            isString(item.documentId) &&
            isString(item.id) &&
            (item.existingOccurrenceId === undefined || isString(item.existingOccurrenceId)),
        )
      ) {
        throw invalid()
      }
      return input.items
    },
    /**
     * ⚠️ O registro devolve **mais** que a listagem (anexos estreitos e `autoDispatch`). O guard aceita
     * as chaves a mais em vez de reusar `isOccurrence`, que é exato de propósito. Spec 269 T1.3: o
     * `email` pronto que a API de antes ainda manda é descartado — o painel não o lê mais.
     */
    registeredOccurrenceFromApi(input: unknown): RegisteredOccurrence {
      if (!isRecord(input)) throw invalid()
      const { attachments, autoDispatch } = input
      const occurrence = Object.fromEntries(
        Object.entries(input).filter(([key]) => !REGISTRATION_ONLY_KEYS.includes(key)),
      )
      if (!isTripOccurrence(occurrence)) throw invalid()
      if (
        attachments !== undefined &&
        !(Array.isArray(attachments) && attachments.every(isOccurrenceAttachmentPosition))
      ) {
        throw invalid()
      }
      /** Spec 185 T6.1 (RF2/RF3): a ocorrência de separação também tenta o despacho automático. */
      if (autoDispatch !== undefined && !isAutoDispatchOutcome(autoDispatch)) throw invalid()
      return {
        ...occurrence,
        attachments: attachments ?? [],
        ...(autoDispatch === undefined ? {} : { autoDispatch }),
      }
    },
    /**
     * Spec 240 T1.1: `PATCH .../items` e `POST .../cancellation` devolvem a ocorrência sem o `email`
     * e sem o `autoDispatch` do registro — `registeredOccurrenceFromApi` as recusaria por isso.
     */
    occurrenceWriteResultFromApi(input: unknown): OccurrenceWriteResult {
      if (!isRecord(input)) throw invalid()
      const { attachments, ...occurrence } = input
      if (!isTripOccurrence(occurrence)) throw invalid()
      if (
        attachments !== undefined &&
        !(Array.isArray(attachments) && attachments.every(isOccurrenceAttachmentPosition))
      ) {
        throw invalid()
      }
      return { ...occurrence, attachments: attachments ?? [] }
    },
    /** Spec 161 T7/T22: `POST .../occurrences/:occurrenceId/attachments` — `{ id, position }`. */
    occurrenceAttachmentPositionFromApi(
      input: unknown,
    ): Readonly<{ id: string; position: number }> {
      if (!isOccurrenceAttachmentPosition(input)) throw invalid()
      return input
    },
    documentProductsFromApi(input: unknown): readonly TripDocumentProduct[] {
      if (!Array.isArray(input) || !input.every(isDocumentProduct)) throw invalid()
      return input
    },
    transitionTripDocumentResultFromApi(input: unknown): TransitionTripDocumentResult {
      if (!isTransitionResult(input)) throw invalid()
      return input
    },
    tripFromApi,
    tripListFromApi(input: unknown): TripPage {
      if (!isRecord(input) || !Array.isArray(input.data) || !isRecord(input.page)) throw invalid()
      const nextCursor = input.page.nextCursor
      if (!isNullableString(nextCursor)) throw invalid()
      const previousCursor = input.page.previousCursor ?? null
      if (!isNullableString(previousCursor)) throw invalid()
      const offset = input.page.offset ?? null
      const total = input.page.total ?? null
      if (!isNullableCount(offset) || !isNullableCount(total)) throw invalid()
      return { items: input.data.map(tripFromApi), nextCursor, offset, previousCursor, total }
    },
  }
}

/**
 * ⚠️ O detalhe da viagem **não valida** `cargoLayout` — ele passa direto, lacuna da spec 076. A
 * prévia valida, porque ela desenha a partir do que chega e um `rows` estranho viraria um baú com
 * fileiras sem dono em vez de um erro.
 */
function isNullableCount(value: unknown): value is null | number {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0)
}

function isCargoLayout(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    Array.isArray(value.rows) &&
    value.rows.every(
      (row) =>
        isRecord(row) &&
        isString(row.label) &&
        isUnsignedInteger(row.loadOrder) &&
        isUnsignedInteger(row.sequence) &&
        typeof row.sideReachable === 'boolean',
    ) &&
    isUnsignedInteger(value.freeRows) &&
    typeof value.orderIsBinding === 'boolean' &&
    /**
     * ⚠️ Tolerante à **ausência**, não ao lixo (spec 100): a API sobe antes do frontend, e recusar o
     * corpo por falta do campo apagaria o painel de carga inteiro na janela entre os dois deploys.
     */
    (value.stopArrangement === undefined ||
      value.stopArrangement === 'depth' ||
      value.stopArrangement === 'grid' ||
      value.stopArrangement === 'lanes') &&
    (value.stopArrangementReason === undefined ||
      typeof value.stopArrangementReason === 'string') &&
    (value.layoutNotes === undefined ||
      (Array.isArray(value.layoutNotes) &&
        value.layoutNotes.every((note) => typeof note === 'string'))) &&
    typeof value.occupancyKnown === 'boolean' &&
    isString(value.overflowM3) &&
    /**
     * Spec 088: os quatro andam juntos — ou o baú tem medida e a planta existe, ou nenhum deles vem.
     * Um só preenchido seria uma planta com metade da escala, desenhada mesmo assim.
     */
    isNullableString(value.bedLengthM) &&
    isNullableString(value.bedSource) &&
    /** API antiga não serve o acesso: sem ele a planta desenha só a traseira, que é o mais restritivo. */
    (value.loadingAccess === undefined || isString(value.loadingAccess)) &&
    /**
     * Spec 096: o arranjo é opcional na resposta — API antiga não o serve, e recusar a resposta
     * inteira por causa dele apagaria a planta que já funciona.
     */
    (value.placement === undefined || value.placement === null || isPlacement(value.placement)) &&
    isNullableString(value.bedWidthM) &&
    isNullableString(value.freeDepthM) &&
    isNullableString(value.overflowDepthM) &&
    Array.isArray(value.stopsWithoutVolume) &&
    /**
     * Spec 144 (D4): a lista do que falta medir é opcional — API antiga não a serve, e recusar a
     * resposta inteira por causa dela apagaria a planta que já funciona.
     */
    (value.pendingMeasurements === undefined ||
      (Array.isArray(value.pendingMeasurements) &&
        value.pendingMeasurements.every(isPendingMeasurement)))
  )
}

const CARGO_ESTIMATE_SOURCES = ['median', 'none', 'note'] as const

/** Spec 144 (D4): uma linha da lista do que falta medir. */
function isPendingMeasurement(value: unknown): value is TripPendingMeasurement {
  return (
    isRecord(value) &&
    isUnsignedInteger(value.boxCount) &&
    isNullableString(value.documentNumber) &&
    isOneOf(value.estimateSource, CARGO_ESTIMATE_SOURCES) &&
    isNullableNumber(value.grossWeightGrams) &&
    isNullableString(value.label) &&
    isNullableString(value.packageBoxId) &&
    isNullableString(value.productCode) &&
    isUnsignedInteger(value.sequence) &&
    isString(value.stopLabel) &&
    isNullableNumber(value.unitsPerBox)
  )
}

/**
 * O arranjo camada por camada. Valida a forma, não cada caixa: são até 600, e percorrer todas em
 * cada resposta custaria mais que desenhá-las.
 */
function isPlacement(value: unknown): boolean {
  if (!isRecord(value)) return false

  return (
    Array.isArray(value.layers) &&
    value.layers.every(
      (layer) => isRecord(layer) && Array.isArray(layer.boxes) && isUnsignedInteger(layer.index),
    ) &&
    Array.isArray(value.unplaced) &&
    isOneOf(value.source, TRIP_OCCUPANCY_SOURCES)
  )
}

/** Spec 075: ausência é `null`, e a tela lê isso como "não dá para dizer" — nunca como zero. */
function isCargoWeight(value: unknown): boolean {
  if (!hasExactKeys(value, TRIP_CARGO_WEIGHT_KEYS)) return false
  return (
    isUnsignedInteger(value.documentsWithoutWeight) &&
    isString(value.grossWeightKilograms) &&
    /** Os dois andam juntos: teto sem percentual, ou percentual sem teto, é resposta pela metade. */
    isNullableString(value.maxPayloadKg) &&
    isNullableString(value.payloadRatio) &&
    isOneOf(value.source, TRIP_OCCUPANCY_SOURCES)
  )
}

/**
 * ⚠️ As quatro origens do total. Origem que esta lista não conhece é **recusa**, não número sem
 * marca: a marca é o que separa "cabe" de "deve caber", e a tela é proibida de imprimir o
 * percentual sozinho.
 */
const TRIP_OCCUPANCY_SOURCES = ['declared', 'estimated', 'measured', 'partial'] as const

function isWeightConcentration(value: unknown): value is TripWeightConcentration {
  return (
    isRecord(value) &&
    isString(value.label) &&
    typeof value.share === 'number' &&
    isString(value.stopId)
  )
}

function isOccupancy(value: unknown): boolean {
  if (!hasExactKeys(value, TRIP_OCCUPANCY_KEYS)) return false
  return (
    isString(value.capacityM3) &&
    isString(value.capacitySource) &&
    isUnsignedInteger(value.documentsWithoutVolume) &&
    isString(value.loadedM3) &&
    isString(value.occupancyRatio) &&
    isOneOf(value.source, TRIP_OCCUPANCY_SOURCES)
  )
}

/**
 * Spec 193 T3.1: quem recebeu entra por `hasKeys`, e chave desconhecida continua recusada. Spec 205
 * RF8: o registro tardio e a máscara do documento entram do mesmo jeito.
 */
function isDeliveryProof(value: unknown): value is DeliveryProof {
  if (
    !hasKeys(value, {
      allowed: [
        ...DELIVERY_PROOF_KEYS,
        ...DELIVERY_PROOF_OPTIONAL_KEYS,
        ...DELIVERY_PROOF_RECEIVED_BY_KEYS,
      ],
      required: DELIVERY_PROOF_KEYS,
    })
  ) {
    return false
  }
  return (
    isString(value.createdAt) &&
    isString(value.downloadUrl) &&
    isString(value.expiresAt) &&
    isString(value.id) &&
    (value.kind === 'photo' || value.kind === 'signature' || value.kind === 'cargo') &&
    (value.receivedBy === undefined ||
      value.receivedBy === null ||
      isOneOf(value.receivedBy, DELIVERY_PROOF_RECEIVED_BY_OPTIONS)) &&
    (value.receivedByDetail === undefined || isNullableString(value.receivedByDetail)) &&
    (value.lateRegistration === undefined || isBoolean(value.lateRegistration)) &&
    (value.capturedAt === undefined || isString(value.capturedAt)) &&
    (value.canhotoMismatch === undefined || isCanhotoMismatch(value.canhotoMismatch)) &&
    (value.canhotoReadNumber === undefined || isString(value.canhotoReadNumber)) &&
    (value.canhotoReadSeries === undefined || isString(value.canhotoReadSeries)) &&
    (value.canhotoReadSource === undefined ||
      isOneOf(value.canhotoReadSource, DELIVERY_PROOF_CANHOTO_READ_SOURCE_OPTIONS)) &&
    (value.canhotoReview === undefined ||
      isOneOf(value.canhotoReview, DELIVERY_PROOF_CANHOTO_REVIEW_OPTIONS)) &&
    (value.canhotoReviewAt === undefined || isString(value.canhotoReviewAt)) &&
    (value.canhotoReviewByName === undefined || isString(value.canhotoReviewByName)) &&
    (value.canhotoReviewNote === undefined || isString(value.canhotoReviewNote)) &&
    (value.canhotoReviewOrigin === undefined ||
      isOneOf(value.canhotoReviewOrigin, DELIVERY_PROOF_CANHOTO_REVIEW_ORIGIN_OPTIONS)) &&
    (value.canhotoReviewReason === undefined ||
      isOneOf(value.canhotoReviewReason, DELIVERY_PROOF_CANHOTO_REVIEW_REASON_OPTIONS)) &&
    (value.distanceMeters === undefined || isNonNegativeFiniteNumber(value.distanceMeters)) &&
    (value.proofRadiusMeters === undefined || isPositiveFiniteNumber(value.proofRadiusMeters)) &&
    (value.processingState === undefined ||
      isOneOf(value.processingState, DELIVERY_PROOF_PROCESSING_STATE_OPTIONS)) &&
    (value.punctuality === undefined ||
      isOneOf(value.punctuality, DELIVERY_PROOF_PUNCTUALITY_OPTIONS)) &&
    (value.receiverDocument === undefined || isString(value.receiverDocument)) &&
    (value.thumbnailUrl === undefined || isString(value.thumbnailUrl)) &&
    isString(value.receiverName)
  )
}

function isDocumentProduct(value: unknown): value is TripDocumentProduct {
  if (!hasExactKeys(value, TRIP_DOCUMENT_PRODUCT_KEYS)) return false
  return (
    isString(value.code) &&
    isString(value.commercialUnit) &&
    isString(value.description) &&
    isUnsignedInteger(value.ordinal) &&
    isString(value.quantity) &&
    isString(value.totalValue) &&
    isString(value.unitValue)
  )
}

/** Exportada para o contrato: a guarda é de chave exata, e campo novo é mudança de contrato. */
/**
 * Spec 166 RF1/RF6. Spec 172 RF1: a unidade deixou de ser fechada em `unit`/`box` — passa a
 * aceitar também a unidade comercial da nota (`KG`, `L`, `CX`...), string livre validada pela API,
 * não por uma lista fixa aqui. Item torto continua recusando a resposta, como qualquer outra forma
 * inesperada — só o valor de `unit` deixou de ser enumerado.
 */
function isOccurrenceProduct(value: unknown): value is OccurrenceProduct {
  return (
    hasKeys(value, {
      /** Spec 247 (ADR-0081 §9): o valor unitário copiado e o valor pago da linha — tolerados antes de a API os publicar. */
      allowed: ['code', 'declaredAmount', 'quantity', 'unit', 'unitValue'],
      required: ['code', 'quantity', 'unit'],
    }) &&
    isString(value.code) &&
    (value.quantity === null || isString(value.quantity)) &&
    (value.unit === null || isString(value.unit)) &&
    isOptionalNullableString(value.declaredAmount) &&
    isOptionalNullableString(value.unitValue) &&
    /** Os dois andam juntos, como no banco — meia contagem não chega à tela. */
    (value.quantity === null) === (value.unit === null)
  )
}

/**
 * Spec 167 RF9: a correção sem o conjunto anterior chegaria à tela como histórico vazio — pior que
 * histórico ausente, porque parece que ninguém mexeu na ocorrência.
 */
export function isOccurrenceCorrection(value: unknown): value is OccurrenceCorrection {
  return (
    hasExactKeys(value, ['correctedAt', 'correctedByName', 'previousItems'] as const) &&
    isString(value.correctedAt) &&
    isNullableString(value.correctedByName) &&
    isEveryItem(value.previousItems, isOccurrenceProduct)
  )
}

/** O motivo é o que justifica o cancelamento: cancelamento sem ele não chega à tela. */
export function isOccurrenceCancellation(value: unknown): value is OccurrenceCancellation {
  return (
    hasExactKeys(value, ['cancelledAt', 'cancelledByName', 'reason'] as const) &&
    isString(value.cancelledAt) &&
    isNullableString(value.cancelledByName) &&
    isString(value.reason)
  )
}

export function isTripOccurrence(value: unknown): value is TripOccurrence {
  if (
    !hasKeys(value, {
      allowed: [...TRIP_OCCURRENCE_KEYS, ...TRIP_OCCURRENCE_OPTIONAL_KEYS],
      required: TRIP_OCCURRENCE_KEYS,
    })
  ) {
    return false
  }
  return (
    (value.actorName === undefined || isNullableString(value.actorName)) &&
    (value.attachments === undefined ||
      (Array.isArray(value.attachments) && value.attachments.every(isOccurrenceAttachment))) &&
    (value.channel === undefined || isOneOf(value.channel, TRIP_FIELD_CHANNELS)) &&
    isString(value.createdAt) &&
    isString(value.id) &&
    isString(value.note) &&
    (value.onBehalfOfDriverName === undefined || isNullableString(value.onBehalfOfDriverName)) &&
    isString(value.occurrenceTypeId) &&
    isString(value.productCode) &&
    (value.productCodes === undefined || isEveryItem(value.productCodes, isString)) &&
    (value.products === undefined || isEveryItem(value.products, isOccurrenceProduct)) &&
    (value.corrections === undefined || isEveryItem(value.corrections, isOccurrenceCorrection)) &&
    (value.cancellation === undefined ||
      value.cancellation === null ||
      isOccurrenceCancellation(value.cancellation)) &&
    (value.stage === 'delivery' || value.stage === 'separation') &&
    (value.typeAllowsMultipleItems === undefined ||
      value.typeAllowsMultipleItems === null ||
      isBoolean(value.typeAllowsMultipleItems)) &&
    (value.typeItemsMode === undefined ||
      value.typeItemsMode === null ||
      isOneOf(value.typeItemsMode, OCCURRENCE_ITEMS_MODES)) &&
    (value.typeIconName === undefined ||
      value.typeIconName === null ||
      isString(value.typeIconName)) &&
    hasValidContractorReplyObject(value.contractorReply) &&
    isString(value.typeName)
  )
}

/** Spec 161 T6/T22: `{ id, position }` de uma foto gravada — sem URL (D5), resposta estreita da
 * rota de anexo (RF6), diferente do formato completo de leitura (RF8, `isOccurrenceAttachment`). */
function isOccurrenceAttachmentPosition(
  value: unknown,
): value is Readonly<{ id: string; position: number }> {
  return (
    hasExactKeys(value, ['id', 'position'] as const) &&
    isString(value.id) &&
    typeof value.position === 'number'
  )
}

/**
 * Spec 179 T304: `attachmentMode` é aditivo (`hasKeys`, não `hasExactKeys`) — API mais nova que o
 * bundle manda o campo, API mais velha não manda, e as duas passam.
 */
function isFieldOccurrenceType(value: unknown): value is FieldOccurrenceType {
  return (
    hasKeys(value, {
      allowed: [...FIELD_OCCURRENCE_TYPE_KEYS, ...FIELD_OCCURRENCE_TYPE_OPTIONAL_KEYS],
      required: FIELD_OCCURRENCE_TYPE_KEYS,
    }) &&
    isString(value.id) &&
    isString(value.name) &&
    hasValidFieldOccurrenceTypeModes(value)
  )
}

/**
 * Spec 246 (ADR-0081 §9): os modos e os mínimos que a API passa a mandar em cada tipo de rua são
 * aditivos — ausentes são API anterior; presentes, só no vocabulário e na faixa.
 */
function hasValidFieldOccurrenceTypeModes(value: Record<string, unknown>): boolean {
  const modeKeys = ['attachmentMode', 'itemsMode', 'noteMode', 'photoMode', 'signatureMode']
  const isEveryModeValid = modeKeys.every(
    (key) => value[key] === undefined || isOneOf(value[key], OCCURRENCE_ATTACHMENT_MODES),
  )
  const isPhotoMinimumValid =
    value.photoMinimumCount === undefined || isPhotoMinimumCount(value.photoMinimumCount)
  const isItemsMinimumValid =
    value.itemsMinimumCount === undefined ||
    value.itemsMinimumCount === null ||
    isPositiveInteger(value.itemsMinimumCount)
  const isStopKindValid =
    value.stopKind === undefined || value.stopKind === null || isString(value.stopKind)
  const isFlowValid = value.flow === undefined || isOneOf(value.flow, OCCURRENCE_TYPE_FLOWS)
  const isAsksClientContactValid =
    value.asksClientContact === undefined || typeof value.asksClientContact === 'boolean'
  const isAsksNewDueDateValid =
    value.asksNewDueDate === undefined || typeof value.asksNewDueDate === 'boolean'
  const isShowClientChargeSealValid =
    value.showClientChargeSealToDriver === undefined ||
    typeof value.showClientChargeSealToDriver === 'boolean'
  const isClientChannelValid =
    value.clientChannel === undefined ||
    isOneOf(value.clientChannel, ['off', 'email', 'whatsapp', 'both'] as const)

  return (
    isAsksClientContactValid &&
    isAsksNewDueDateValid &&
    isShowClientChargeSealValid &&
    isClientChannelValid &&
    isEveryModeValid &&
    isPhotoMinimumValid &&
    isItemsMinimumValid &&
    isStopKindValid &&
    isFlowValid &&
    hasValidReturnRequirementFields(value)
  )
}

function isTimelineStopReference(value: unknown): value is TripTimelineStopReference {
  return (
    hasExactKeys(value, TRIP_TIMELINE_STOP_REFERENCE_KEYS) &&
    isString(value.id) &&
    isUnsignedInteger(value.sequence)
  )
}

function isTimelineDocumentReference(value: unknown): value is TripTimelineDocumentReference {
  return (
    hasExactKeys(value, TRIP_TIMELINE_DOCUMENT_REFERENCE_KEYS) &&
    isString(value.id) &&
    isNullableString(value.number) &&
    isNullableString(value.series)
  )
}

function isTimelineOccurrenceReference(value: unknown): value is TripTimelineOccurrenceReference {
  if (
    !hasKeys(value, {
      allowed: [
        ...TRIP_TIMELINE_OCCURRENCE_REFERENCE_KEYS,
        ...TRIP_TIMELINE_OCCURRENCE_REFERENCE_OPTIONAL_KEYS,
      ],
      required: TRIP_TIMELINE_OCCURRENCE_REFERENCE_KEYS,
    })
  ) {
    return false
  }
  return (
    isString(value.note) &&
    isString(value.typeName) &&
    (value.attachmentCount === undefined || isUnsignedInteger(value.attachmentCount)) &&
    (value.cancellation === undefined ||
      value.cancellation === null ||
      isOccurrenceCancellation(value.cancellation))
  )
}

/**
 * Spec 206 T0.3 (D12): o item que **só** peca no vocabulário do `kind`. É deliberadamente estreito —
 * exige objeto e `kind` de texto — para que `null`, `42` e string solta continuem reprovando a página
 * em vez de desaparecerem em silêncio.
 */
function hasUnknownTimelineKind(value: unknown): boolean {
  return isRecord(value) && isString(value.kind) && !isOneOf(value.kind, TRIP_TIMELINE_KINDS)
}

/** ADR-0081 §6: a coordenada só existe aqui dentro — nunca como chave solta no item. */
function isTimelineLocation(value: unknown): value is TripTimelineLocation {
  return (
    hasExactKeys(value, TRIP_TIMELINE_LOCATION_KEYS) &&
    (value.accuracyMeters === null || isNonNegativeFiniteNumber(value.accuracyMeters)) &&
    isString(value.capturedAt) &&
    (value.distanceMeters === null || isNonNegativeFiniteNumber(value.distanceMeters)) &&
    isFiniteNumber(value.latitude) &&
    isFiniteNumber(value.longitude)
  )
}

function isTimelineAddressChange(value: unknown): value is TripTimelineAddressChange {
  return (
    hasExactKeys(value, TRIP_TIMELINE_ADDRESS_CHANGE_KEYS) &&
    isString(value.origin) &&
    (value.displacementMeters === null || isNonNegativeFiniteNumber(value.displacementMeters))
  )
}

/** Spec 228 D8: o `addressChange` é do item do endereço e de mais nenhum; nele, é obrigatório. */
function hasAddressChangeForKind(value: Readonly<Record<string, unknown>>): boolean {
  if (value.kind !== 'stop.address_corrected') return value.addressChange === undefined
  return isTimelineAddressChange(value.addressChange)
}

/** Spec 240: `cancellation` ausente (API anterior) lê como `null`; o item sem ocorrência passa como veio. */
function withOccurrenceCancellation(item: TripTimelineItem): TripTimelineItem {
  if (item.occurrence === null || item.occurrence.cancellation !== undefined) return item
  return { ...item, occurrence: { ...item.occurrence, cancellation: null } }
}

/**
 * Spec 158 D6/aceite 8: chave desconhecida, `channel`/`kind` fora do vocabulário são recusados —
 * `actorUserId`, `receiverName`, `receiverDocumentMasked`, `objectKey` nunca fazem parte das chaves
 * do item, então uma chave a mais já reprova por si. A coordenada só entra em `location` (ADR-0081 §6).
 */
function isTimelineItem(value: unknown): value is TripTimelineItem {
  if (
    !hasKeys(value, {
      allowed: [...TRIP_TIMELINE_ITEM_KEYS, ...TRIP_TIMELINE_ITEM_OPTIONAL_KEYS],
      required: TRIP_TIMELINE_ITEM_KEYS,
    })
  ) {
    return false
  }
  return (
    (value.lateRegistration === undefined || isBoolean(value.lateRegistration)) &&
    (value.recordedTogether === undefined || isBoolean(value.recordedTogether)) &&
    hasAddressChangeForKind(value) &&
    hasCrewTransferForKind(value) &&
    hasDocumentReleaseForKind(value) &&
    hasDocumentsAddedForKind(value) &&
    hasNfeXmlDeliveryForKind(value) &&
    (value.isSystemActor === undefined || isBoolean(value.isSystemActor)) &&
    (value.location === null || isTimelineLocation(value.location)) &&
    (value.locationState === null || isOneOf(value.locationState, TRIP_TIMELINE_LOCATION_STATES)) &&
    isNullableString(value.actorName) &&
    (value.channel === null || isOneOf(value.channel, TRIP_FIELD_CHANNELS)) &&
    isNullableString(value.closeReason) &&
    (value.document === null || isTimelineDocumentReference(value.document)) &&
    isNullableString(value.fromStatus) &&
    isString(value.id) &&
    isOneOf(value.kind, TRIP_TIMELINE_KINDS) &&
    (value.occurrence === null || isTimelineOccurrenceReference(value.occurrence)) &&
    isString(value.occurredAt) &&
    isNullableString(value.onBehalfOfDriverName) &&
    isNullableString(value.recordedAt) &&
    isNullableString(value.returnReason) &&
    (value.stop === null || isTimelineStopReference(value.stop)) &&
    isNullableString(value.toStatus)
  )
}

function isGeometryPoint(
  value: unknown,
): value is Readonly<{ latitude: string; longitude: string }> {
  return isRecord(value) && isString(value.latitude) && isString(value.longitude)
}

/**
 * ⚠️ Número **finito**, não só `number`: `NaN` e infinito atravessam `typeof` e vão parar numa soma
 * que devolve tempo de roteiro sem valor nenhum.
 */
function isGeometryLeg(value: unknown): value is RouteGeometryLeg {
  return (
    isRecord(value) &&
    typeof value.distanceMetres === 'number' &&
    Number.isFinite(value.distanceMetres) &&
    typeof value.durationSeconds === 'number' &&
    Number.isFinite(value.durationSeconds)
  )
}

function isGeometryTollBooth(value: unknown): value is RouteGeometryTollBooth {
  return (
    isRecord(value) &&
    isOptionalNullableString(value.chargeCar) &&
    isOptionalNullableString(value.chargePerAxle) &&
    isOptionalNullableString(value.effectiveChargePerAxle) &&
    typeof value.fellBackToManual === 'boolean' &&
    isOptionalNullableString(value.total) &&
    isString(value.latitude) &&
    isString(value.longitude) &&
    isNullableString(value.name) &&
    isNullableString(value.operator) &&
    typeof value.osmNodeId === 'number' &&
    Number.isFinite(value.osmNodeId) &&
    /**
     * ⚠️ Tolerante à **ausência**, não ao lixo: API antiga não manda o campo, e recusar a praça
     * inteira por causa dele apagaria o pedágio da tela durante a janela entre subir a API e subir
     * o frontend. Presente, tem de ser inteiro.
     */
    (value.legIndex === undefined ||
      value.legIndex === null ||
      (typeof value.legIndex === 'number' && Number.isInteger(value.legIndex)))
  )
}

/**
 * Se o catálogo de praças está carregado e em dia — `empty` não pode virar "sem pedágio na rota"
 * (ver `TollCatalogView`).
 */
function isGeometryTollCatalog(value: unknown): value is TollCatalogView {
  return (
    isRecord(value) &&
    isNullableString(value.observedOn) &&
    isOneOf(value.status, TOLL_CATALOG_STATUSES)
  )
}

/** Spec 090 T7: o pedágio vem na resposta da geometria — validado com o mesmo rigor de qualquer dado. */
function isGeometryToll(value: unknown): value is RouteGeometryToll {
  if (!isRecord(value)) return false
  const {
    axles,
    booths,
    boothsFallenBackToManual,
    boothsWithoutCharge,
    catalog,
    chargePerAxle,
    paymentMode,
    tariffObservedOn,
    total,
  } = value
  return (
    isRecord(axles) &&
    typeof axles.count === 'number' &&
    isOneOf(axles.source, AXLE_COUNT_SOURCES) &&
    Array.isArray(booths) &&
    booths.every(isGeometryTollBooth) &&
    typeof boothsFallenBackToManual === 'number' &&
    typeof boothsWithoutCharge === 'number' &&
    isGeometryTollCatalog(catalog) &&
    isString(value.multiplierLabel) &&
    isOptionalString(chargePerAxle) &&
    isOneOf(paymentMode, TOLL_PAYMENT_MODES) &&
    isNullableString(tariffObservedOn) &&
    isOptionalString(total)
  )
}

/** Spec 096 T1: a alternativa de rota, com a mesma forma que a geometria — mais o custo total. */
/** ⚠️ Índice fora da lista é ausência: a tela cai na principal em vez de ler `undefined`. */
function readOptionIndex(input: {
  readonly index: unknown
  readonly optionCount: number
}): null | number {
  const { index, optionCount } = input
  if (typeof index !== 'number' || !Number.isInteger(index)) return null
  return index >= 0 && index < optionCount ? index : null
}

type RawGeometryOption = Omit<RouteGeometryOption, 'isNoToll' | 'signature'> &
  Readonly<{ isNoToll?: unknown; signature?: unknown }>

/**
 * A assinatura e a marca de sem pedágio são lidas à parte: resposta anterior à spec 153 não as
 * traz, e isso não invalida a opção — só deixa a rota sem identidade para reproduzir (`null`).
 */
function toGeometryOption(option: RawGeometryOption): RouteGeometryOption {
  const { isNoToll, signature, ...rest } = option
  return { ...rest, isNoToll: isNoToll === true, signature: isString(signature) ? signature : null }
}

function isGeometryOption(value: unknown): value is RawGeometryOption {
  if (!isRecord(value)) return false
  const {
    distanceMeters,
    durationSeconds,
    fuelTotal,
    isNoToll,
    legs,
    points,
    signature,
    toll,
    totalCost,
  } = value
  return (
    typeof distanceMeters === 'number' &&
    Number.isFinite(distanceMeters) &&
    typeof durationSeconds === 'number' &&
    Number.isFinite(durationSeconds) &&
    isOptionalNullableString(fuelTotal) &&
    (isNoToll === undefined || typeof isNoToll === 'boolean') &&
    Array.isArray(legs) &&
    legs.every(isGeometryLeg) &&
    Array.isArray(points) &&
    points.every(isGeometryPoint) &&
    (signature === undefined || isNullableString(signature)) &&
    (toll === null || isGeometryToll(toll)) &&
    isOptionalNullableString(totalCost)
  )
}

function isNullableNumber(value: unknown): value is null | number {
  return value === null || (typeof value === 'number' && Number.isFinite(value))
}

/**
 * ⚠️ Distinta de `isNullableString`: aqui a **chave pode estar ausente** (spec 153 D10, dinheiro
 * sem `trip.financials`) — `undefined` é uma resposta válida, não malformação.
 */
function isOptionalNullableString(value: unknown): value is null | string | undefined {
  return value === undefined || isNullableString(value)
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || isString(value)
}

/** Chaves que só a resposta do registro traz; ficam fora do guard exato da ocorrência. */
const REGISTRATION_ONLY_KEYS: readonly string[] = ['attachments', 'autoDispatch', 'email']

const OCCURRENCE_TYPE_REQUIRED_KEYS = [
  'active',
  'emailTemplateKey',
  'id',
  'name',
  'notifies',
  'stage',
] as const

/**
 * Spec 166/164: `allowsMultipleItems` e `redeliveryPolicy` nasceram depois do tipo — API anterior
 * ao marcador não os manda. Exigi-los em `hasExactKeys` derrubaria o catálogo inteiro e a consulta
 * de tipos que alimenta o diálogo de registro (achado B7 da revisão). Ausente degrada para o
 * padrão de hoje, em `toOccurrenceType`; presente continua validado como antes.
 */
type RawOccurrenceType = Omit<
  OccurrenceType,
  | 'allowsMultipleItems'
  | 'attachmentMode'
  | 'contractorScope'
  | 'contractors'
  | 'flow'
  | 'itemsMinimumCount'
  | 'itemsMode'
  | 'leavesDocumentBehind'
  | 'moments'
  | 'noteMode'
  | 'photoMinimumCount'
  | 'redeliveryPolicy'
  | 'signatureMode'
> &
  Readonly<{
    allowsMultipleItems?: unknown
    attachmentMode?: unknown
    contractorScope?: unknown
    contractors?: unknown
    contractorMailTemplateId?: unknown
    emailBody?: unknown
    emailItemLineTemplate?: unknown
    emailSubject?: unknown
    emailsContractor?: unknown
    flow?: unknown
    itemsMinimumCount?: unknown
    itemsMode?: unknown
    leavesDocumentBehind?: unknown
    moments?: unknown
    noteMode?: unknown
    photoMinimumCount?: unknown
    redeliveryPolicy?: unknown
    signatureMode?: unknown
    stopKind?: unknown
    referenceNumberMode?: unknown
    referenceNumberLabel?: unknown
    declaredAmountMode?: unknown
    declaredAmountScope?: unknown
    declaredAmountLabel?: unknown
    arrivalTimeMode?: unknown
    locationMode?: unknown
    minWaitAfterArrivalMinutes?: unknown
  }>

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

function isPhotoMinimumCount(value: unknown): boolean {
  return (
    isPositiveInteger(value) &&
    value >= OCCURRENCE_PHOTO_MINIMUM_COUNT.min &&
    value <= OCCURRENCE_PHOTO_MINIMUM_COUNT.max
  )
}

function isOccurrenceTypeContractor(value: unknown): value is Readonly<Record<string, unknown>> {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.displayName) &&
    isString(value.taxId) &&
    isString(value.status)
  )
}

function isOccurrenceTypeMailWatcher(value: unknown): value is Readonly<Record<string, unknown>> {
  return (
    isRecord(value) &&
    isString(value.userId) &&
    isString(value.name) &&
    isString(value.status) &&
    isBoolean(value.eligible)
  )
}

function isOccurrenceTypeMailRecipient(value: unknown): value is Readonly<Record<string, unknown>> {
  return (
    isRecord(value) &&
    isString(value.contactId) &&
    isString(value.contractorId) &&
    isString(value.name) &&
    isString(value.email) &&
    isString(value.status) &&
    isBoolean(value.receivesOccurrences)
  )
}

function isOccurrenceType(value: unknown): value is RawOccurrenceType {
  if (
    !hasKeys(value, {
      /**
       * Spec 179: `attachmentMode` sai da API (`/company-settings/occurrence-types`) e o editor o
       * consome (T401). Ausente é API anterior ao campo e vira `off` em `toOccurrenceType`;
       * presente, só o vocabulário do comprovante passa.
       */
      allowed: [
        ...OCCURRENCE_TYPE_REQUIRED_KEYS,
        'allowsMultipleItems',
        'attachmentMode',
        /** A API já manda `emailsContractor` (183) e `stopKind` (218); o painel os ignora, mas não reprova por eles. */
        'emailsContractor',
        /** Spec 218 (RF-B5): mesma tolerância — ausente é API anterior ao campo, vira `document`. */
        'flow',
        /** Spec 255 T1.1 (ADR-0081 §9): o ícone do tipo, tolerado antes de a API mandá-lo. */
        'iconName',
        /** Spec 246 T1c.4: quantidade mínima de produtos (nulo = todos os itens), tolerada antes de a API mandá-la. */
        'itemsMinimumCount',
        /** Spec 241 RF1: mesma tolerância — ausente é API anterior ao campo e continua ausente. */
        'itemsMode',
        /** Spec 185 T6.1 (D2): mesma tolerância — ausente é API anterior ao campo. */
        'leavesDocumentBehind',
        /** Spec 246 T1b.1b: o painel tolera os momentos antes de a API mandá-los; sem eles não oferece o seletor. */
        'moments',
        /** Spec 246 T2.4 (ADR-0081 §9): os modos da observação e da assinatura, tolerados antes de a API mandá-los. */
        'noteMode',
        /** Spec 246 T1c.4: quantidade mínima de fotos (1..5), tolerada antes de a API mandá-la. */
        'photoMinimumCount',
        'redeliveryPolicy',
        'signatureMode',
        'stopKind',
        /** Spec 247 T1.1 (ADR-0081 §9): os campos da devolução com somas, tolerados antes de a API mandá-los. */
        'referenceNumberMode',
        'referenceNumberLabel',
        'declaredAmountMode',
        'declaredAmountScope',
        'declaredAmountLabel',
        /** Spec 315 (ADR-0081 §9): localização, horário de chegada e espera mínima, tolerados antes de a API mandá-los. */
        'arrivalTimeMode',
        'locationMode',
        'minWaitAfterArrivalMinutes',
        /** Spec 271 (D14): a API ainda pode mandar a chave da 269 até a etapa B: tolerada e ignorada (não chega ao tipo). */
        'contractorMailTemplateId',
        /** Spec 270 T1.1 (ADR-0107, ADR-0081 §9): o escopo de contratantes do tipo, tolerado antes de a API mandá-lo. */
        'contractorScope',
        'contractors',
        /** Spec 271 T1.1 (ADR-0108, ADR-0081 §9): o bloco "E-mail à contratante" do tipo, tolerado antes de a API mandá-lo. */
        'contractorNotificationTemplateKey',
        'contractorMailWatchers',
        'contractorMailRecipients',
        'missingNotificationTemplate',
        /** Spec 281 T8b: pedir o contato do cliente ao motorista na abertura, tolerado antes de a API mandá-lo. */
        'asksClientContact',
        'asksNewDueDate',
        /** Spec 317 T14a: o aviso de possível cobrança ao motorista, tolerado antes de a API mandá-lo. */
        'showClientChargeSealToDriver',
        'clientChannel',
        /** Até a etapa B a API ainda pode mandar o texto antigo do e-mail (rollback da API): tolerado e ignorado. */
        'emailBody',
        'emailItemLineTemplate',
        'emailSubject',
        ...CONTRACTOR_REPLY_TYPE_KEYS,
      ],
      required: OCCURRENCE_TYPE_REQUIRED_KEYS,
    })
  ) {
    return false
  }
  return (
    isBoolean(value.active) &&
    (value.allowsMultipleItems === undefined || isBoolean(value.allowsMultipleItems)) &&
    (value.attachmentMode === undefined ||
      isOneOf(value.attachmentMode, OCCURRENCE_ATTACHMENT_MODES)) &&
    (value.emailsContractor === undefined || isBoolean(value.emailsContractor)) &&
    (value.stopKind === undefined || value.stopKind === null || isString(value.stopKind)) &&
    (value.contractorNotificationTemplateKey === undefined ||
      value.contractorNotificationTemplateKey === null ||
      isString(value.contractorNotificationTemplateKey)) &&
    (value.contractorMailWatchers === undefined ||
      isEveryItem(value.contractorMailWatchers, isOccurrenceTypeMailWatcher)) &&
    (value.contractorMailRecipients === undefined ||
      isEveryItem(value.contractorMailRecipients, isOccurrenceTypeMailRecipient)) &&
    (value.missingNotificationTemplate === undefined ||
      isBoolean(value.missingNotificationTemplate)) &&
    (value.contractorScope === undefined || isString(value.contractorScope)) &&
    (value.contractors === undefined ||
      isEveryItem(value.contractors, isOccurrenceTypeContractor)) &&
    (value.emailTemplateKey === null || isString(value.emailTemplateKey)) &&
    (value.flow === undefined || isOneOf(value.flow, OCCURRENCE_TYPE_FLOWS)) &&
    isString(value.id) &&
    (value.itemsMinimumCount === undefined ||
      value.itemsMinimumCount === null ||
      isPositiveInteger(value.itemsMinimumCount)) &&
    (value.itemsMode === undefined || isOneOf(value.itemsMode, OCCURRENCE_ITEMS_MODES)) &&
    (value.noteMode === undefined || isOneOf(value.noteMode, OCCURRENCE_ATTACHMENT_MODES)) &&
    (value.signatureMode === undefined ||
      isOneOf(value.signatureMode, OCCURRENCE_ATTACHMENT_MODES)) &&
    (value.leavesDocumentBehind === undefined || isBoolean(value.leavesDocumentBehind)) &&
    (value.moments === undefined ||
      isEveryItem(value.moments, (moment) => isOneOf(moment, OCCURRENCE_MOMENTS))) &&
    isString(value.name) &&
    isBoolean(value.notifies) &&
    (value.photoMinimumCount === undefined || isPhotoMinimumCount(value.photoMinimumCount)) &&
    (value.redeliveryPolicy === undefined ||
      value.redeliveryPolicy === 'unset' ||
      value.redeliveryPolicy === 'allowed' ||
      value.redeliveryPolicy === 'blocked') &&
    (value.stage === 'delivery' || value.stage === 'separation') &&
    /** Spec 247 T1.1: os campos opcionais da devolução. */
    (value.referenceNumberMode === undefined ||
      isOneOf(value.referenceNumberMode, ['off', 'optional', 'required'])) &&
    (value.referenceNumberLabel === undefined || isString(value.referenceNumberLabel)) &&
    (value.declaredAmountMode === undefined ||
      isOneOf(value.declaredAmountMode, ['off', 'optional', 'required'])) &&
    (value.declaredAmountScope === undefined ||
      isOneOf(value.declaredAmountScope, ['item', 'occurrence'])) &&
    (value.declaredAmountLabel === undefined || isString(value.declaredAmountLabel)) &&
    (value.locationMode === undefined ||
      isOneOf(value.locationMode, ['off', 'optional', 'required'])) &&
    (value.arrivalTimeMode === undefined ||
      isOneOf(value.arrivalTimeMode, ['off', 'optional', 'required'])) &&
    (value.minWaitAfterArrivalMinutes === undefined ||
      value.minWaitAfterArrivalMinutes === null ||
      Number.isInteger(value.minWaitAfterArrivalMinutes)) &&
    (value.iconName === undefined || value.iconName === null || isString(value.iconName)) &&
    hasValidContractorReplyTypeFields(value)
  )
}

/** Achado B7: `allowsMultipleItems` nasce `true` (comportamento de hoje) e `redeliveryPolicy`
 * nasce `unset` (D1/RF1) — os mesmos padrões documentados em `occurrence.constant.ts`.
 * `leavesDocumentBehind` nasce `false` (spec 185 T6.1 D2), o mesmo padrão do banco. */
function toOccurrenceType(raw: RawOccurrenceType): OccurrenceType {
  const {
    allowsMultipleItems,
    attachmentMode,
    contractorScope,
    contractors,
    contractorMailTemplateId,
    flow,
    itemsMinimumCount,
    itemsMode,
    leavesDocumentBehind,
    moments,
    noteMode,
    photoMinimumCount,
    redeliveryPolicy,
    signatureMode,
    referenceNumberMode,
    referenceNumberLabel,
    declaredAmountMode,
    declaredAmountScope,
    declaredAmountLabel,
    arrivalTimeMode,
    locationMode,
    minWaitAfterArrivalMinutes,
    emailBody,
    emailItemLineTemplate,
    emailSubject,
    iconName,
    ...rest
  } = raw
  void [contractorMailTemplateId, emailBody, emailItemLineTemplate, emailSubject]
  return {
    ...rest,
    ...(isOneOf(itemsMode, OCCURRENCE_ITEMS_MODES) ? { itemsMode } : {}),
    ...(Array.isArray(moments) ? { moments: moments as readonly OccurrenceMoment[] } : {}),
    /** Spec 270: valor desconhecido do escopo lê-se como `all` — nunca restringe por engano. */
    ...(isString(contractorScope)
      ? {
          contractorScope:
            contractorScope === OCCURRENCE_TYPE_CONTRACTOR_SCOPE.listed
              ? OCCURRENCE_TYPE_CONTRACTOR_SCOPE.listed
              : OCCURRENCE_TYPE_CONTRACTOR_SCOPE.all,
        }
      : {}),
    ...(Array.isArray(contractors)
      ? { contractors: contractors as readonly OccurrenceTypeContractor[] }
      : {}),
    ...(itemsMinimumCount === null || typeof itemsMinimumCount === 'number'
      ? { itemsMinimumCount }
      : {}),
    ...(isOneOf(noteMode, OCCURRENCE_ATTACHMENT_MODES) ? { noteMode } : {}),
    ...(isPhotoMinimumCount(photoMinimumCount)
      ? { photoMinimumCount: photoMinimumCount as number }
      : {}),
    ...(isOneOf(signatureMode, OCCURRENCE_ATTACHMENT_MODES) ? { signatureMode } : {}),
    ...(isString(referenceNumberMode) ? { referenceNumberMode } : {}),
    ...(isString(referenceNumberLabel) ? { referenceNumberLabel } : {}),
    ...(isString(declaredAmountMode) ? { declaredAmountMode } : {}),
    ...(isString(declaredAmountScope) ? { declaredAmountScope } : {}),
    ...(isString(declaredAmountLabel) ? { declaredAmountLabel } : {}),
    ...(isOneOf(locationMode, OCCURRENCE_ATTACHMENT_MODES) ? { locationMode } : {}),
    ...(isOneOf(arrivalTimeMode, OCCURRENCE_ATTACHMENT_MODES) ? { arrivalTimeMode } : {}),
    ...(typeof minWaitAfterArrivalMinutes === 'number' || minWaitAfterArrivalMinutes === null
      ? { minWaitAfterArrivalMinutes }
      : {}),
    ...(isString(iconName) ? { iconName } : {}),
    allowsMultipleItems: isBoolean(allowsMultipleItems) ? allowsMultipleItems : true,
    attachmentMode: isOneOf(attachmentMode, OCCURRENCE_ATTACHMENT_MODES) ? attachmentMode : 'off',
    flow: isOneOf(flow, OCCURRENCE_TYPE_FLOWS) ? flow : 'document',
    leavesDocumentBehind: isBoolean(leavesDocumentBehind) ? leavesDocumentBehind : false,
    redeliveryPolicy:
      redeliveryPolicy === 'allowed' ||
      redeliveryPolicy === 'blocked' ||
      redeliveryPolicy === 'unset'
        ? redeliveryPolicy
        : 'unset',
  }
}
