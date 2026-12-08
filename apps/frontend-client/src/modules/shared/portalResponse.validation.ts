/* Copyright (c) 2026 Ada Technology. MIT License. */
import { ADVANCED_FIELD_TYPE } from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'
import type {
  AdvancedFilterField,
  AdvancedFilterOperator,
  SavedProofFilter,
} from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'
import { cleanName } from '@/modules/shared/reportFormat.service'
import type {
  AddressChangeBlockReason,
  AddressChangeRequest,
  AddressChangeState,
  AddressChangeStatus,
  ChargeBatch,
  ChargeBatchItem,
  Delivery,
  DeliveryEventKind,
  DeliveryLastEvent,
  DeliveryTimes,
  DeliveryVehicleCategory,
  GeoPoint,
  StageDuration,
  DeliveryCrew,
  DeliveryEvents,
  DeliveryProof,
  DeliveryProofKind,
  ProofExport,
  ProofExportLink,
  ProofExportPreview,
  ProofExportStatus,
  DeliveryLocation,
  DeliveryPage,
  DeliverySchedule,
  DeliverySummaryCounts,
  Occurrence,
  OccurrenceAttachment,
  OccurrenceDecisionKind,
  OccurrenceDecisionResult,
  PortalConversation,
  PortalConversationAttachment,
  PortalConversationChannel,
  PickupRequest,
  PickupRequestAddress,
  PickupRequestStatus,
  PortalProfile,
  WhatsAppPhoneState,
  WhatsAppPhoneStatus,
  WhatsAppVerification,
  PortalSupport,
  PortalConversationMessage,
} from './portal.types'

/**
 * A resposta da API é **entrada não confiável** como qualquer outra fronteira (`security.md` §3), e
 * este app não usa zod — a validação é type guard escrito à mão, igual ao painel.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  return typeof value === 'string' ? value : ''
}

function readNullableString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key]
  return typeof value === 'string' ? value : null
}

const DECIMAL = /^-?\d+(\.\d+)?$/u

const VEHICLE_CATEGORIES: ReadonlySet<unknown> = new Set([
  'motorcycle',
  'semitrailer',
  'truck',
  'unknown',
  'utility',
  'van',
])

/** Categoria fora da lista (servidor novo ou antigo) vira `unknown`: o portal desenha o caminhão. */
function readVehicleCategory(value: unknown): DeliveryVehicleCategory {
  return VEHICLE_CATEGORIES.has(value) ? (value as DeliveryVehicleCategory) : 'unknown'
}

function readPoint(value: unknown): GeoPoint | null {
  if (!isRecord(value)) return null
  const latitude = readString(value, 'latitude')
  const longitude = readString(value, 'longitude')

  return DECIMAL.test(latitude) && DECIMAL.test(longitude) ? { latitude, longitude } : null
}

/** Barracão da empresa (spec 354 T6.11); sem coordenada confiável é ausência, nunca ponto inventado. */
export function toDepotPoint(payload: unknown): GeoPoint | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null

  return readPoint(payload.data.point)
}

function readLastEvent(value: unknown): DeliveryLastEvent | null {
  const point = readPoint(value)
  if (point === null || !isRecord(value)) return null

  return {
    ...point,
    kind: readString(value, 'kind'),
    occurredAt: readNullableString(value, 'occurredAt'),
  }
}

function readNullableNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function cleanNullable(value: string | null): string | null {
  return value === null ? null : cleanName(value)
}

function readStage(value: unknown): StageDuration {
  const record = isRecord(value) ? value : {}
  return { hours: readNullableNumber(record, 'hours'), samples: readCount(record, 'samples') }
}

function readMoney(record: Record<string, unknown>, key: string): string {
  const value = readString(record, key)
  return DECIMAL.test(value) ? value : '0'
}

function toDeliveryTimes(value: unknown): DeliveryTimes | null {
  if (!isRecord(value) || !isRecord(value.stages)) return null
  const forecast = isRecord(value.forecast) ? value.forecast : {}
  const amount = isRecord(value.value) ? value.value : {}
  const daily = Array.isArray(value.daily) ? value.daily.filter(isRecord) : []

  return {
    daily: daily.map((row) => ({
      day: readString(row, 'day'),
      delivered: readCount(row, 'delivered'),
    })),
    forecast: {
      completesBy: readNullableString(forecast, 'completesBy'),
      open: readCount(forecast, 'open'),
      overdue: readCount(forecast, 'overdue'),
      remainingHours: readNullableNumber(forecast, 'remainingHours'),
      withForecast: readCount(forecast, 'withForecast'),
    },
    onTime: readCount(value, 'onTime'),
    stages: {
      arrivedToDelivered: readStage(value.stages.arrivedToDelivered),
      issuedToDelivered: readStage(value.stages.issuedToDelivered),
      issuedToSeparated: readStage(value.stages.issuedToSeparated),
      loadedToArrived: readStage(value.stages.loadedToArrived),
      loadedToDelivered: readStage(value.stages.loadedToDelivered),
      separatedToLoaded: readStage(value.stages.separatedToLoaded),
    },
    value: {
      delivered: readMoney(amount, 'delivered'),
      inTransit: readMoney(amount, 'inTransit'),
      total: readMoney(amount, 'total'),
    },
    withEstimate: readCount(value, 'withEstimate'),
  }
}

export function toDeliveries(payload: unknown): readonly Delivery[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return []

  return payload.data.filter(isRecord).map((row) => ({
    accessKey: readString(row, 'accessKey'),
    deliveredAt: readNullableString(row, 'deliveredAt'),
    destinationCity: readNullableString(row, 'destinationCity'),
    destinationPoint: readPoint(row.destinationPoint),
    destinationState: readNullableString(row, 'destinationState'),
    estimatedArrivalAt: readNullableString(row, 'estimatedArrivalAt'),
    issuedAt: readString(row, 'issuedAt'),
    lastEvent: readLastEvent(row.lastEvent),
    loadedAt: readNullableString(row, 'loadedAt'),
    arrivalToDeliveryMinutes: readNullableNumber(row, 'arrivalToDeliveryMinutes'),
    arrivedAt: readNullableString(row, 'arrivedAt'),
    separatedAt: readNullableString(row, 'separatedAt'),
    totalValue: readString(row, 'totalValue'),
    number: readString(row, 'number'),
    recipientName: cleanNullable(readNullableString(row, 'recipientName')),
    returnReason: readNullableString(row, 'returnReason'),
    separationStatus: readNullableString(row, 'separationStatus'),
    series: readString(row, 'series'),
    tripStatus: readNullableString(row, 'tripStatus'),
    vehicleCategory: readVehicleCategory(row.vehicleCategory),
  }))
}

/** Servidor antigo não manda `pagination`: sem cursor é página única. */
export function toDeliveryPage(payload: unknown): DeliveryPage {
  const pagination =
    isRecord(payload) && isRecord(payload.pagination) ? payload.pagination : undefined

  return {
    deliveries: toDeliveries(payload),
    nextCursor: pagination === undefined ? null : readNullableString(pagination, 'nextCursor'),
  }
}

function readCount(record: Record<string, unknown>, key: string): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

export function toDeliverySummary(payload: unknown): DeliverySummaryCounts {
  const data = isRecord(payload) && isRecord(payload.data) ? payload.data : {}

  return {
    delivered: readCount(data, 'delivered'),
    inTransit: readCount(data, 'inTransit'),
    late: readCount(data, 'late'),
    openOccurrences: readCount(data, 'openOccurrences'),
    occurrencesByType: (Array.isArray(data.occurrencesByType) ? data.occurrencesByType : [])
      .filter(isRecord)
      .map((row) => ({
        averageResolutionHours: readNullableNumber(row, 'averageResolutionHours'),
        resolved: readCount(row, 'resolved'),
        total: readCount(row, 'total'),
        totalValue: readNullableString(row, 'totalValue'),
        typeName: readString(row, 'typeName'),
      }))
      .filter((row) => row.typeName !== ''),
    returned: readCount(data, 'returned'),
    times: toDeliveryTimes(data.times),
    total: readCount(data, 'total'),
    waiting: readCount(data, 'waiting'),
  }
}

const WHATSAPP_DIGITS = /^\d{12,13}$/u

/** Número que não é 12–13 dígitos vira ausência: link quebrado é pior que botão escondido. */
export function toSupport(payload: unknown): PortalSupport {
  if (!isRecord(payload) || !isRecord(payload.data)) return { whatsapp: null }
  const number = readNullableString(payload.data, 'whatsapp')

  return { whatsapp: number !== null && WHATSAPP_DIGITS.test(number) ? number : null }
}

/** `data: null` é ausência de posição agora — e é o caso normal, não erro. */
export function toDeliveryLocation(payload: unknown): DeliveryLocation | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null
  const row = payload.data
  const latitude = readString(row, 'latitude')
  const longitude = readString(row, 'longitude')
  if (latitude === '' || longitude === '') return null

  return { latitude, longitude, recordedAt: readString(row, 'recordedAt') }
}

const EVENT_KINDS: readonly DeliveryEventKind[] = [
  'received',
  'separated',
  'loaded',
  'en_route',
  'arrived',
  'delivered',
  'returned',
]

const PROOF_KINDS: readonly DeliveryProofKind[] = ['cargo', 'photo', 'signature']

/** Item que não se lê sai da lista: tipo desconhecido não vira miniatura sem rótulo. */
export function toDeliveryProofs(payload: unknown): readonly DeliveryProof[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return []
  return payload.data.flatMap((item: unknown) => {
    if (!isRecord(item)) return []
    const kind = PROOF_KINDS.find((candidate) => candidate === item.kind)
    const createdAt = readString(item, 'createdAt')
    const { position } = item
    if (kind === undefined || createdAt === '') return []
    if (typeof position !== 'number' || !Number.isInteger(position) || position < 1) return []
    return [{ createdAt, hasThumbnail: item.hasThumbnail === true, kind, position }]
  })
}

const PROOF_EXPORT_STATUSES: readonly ProofExportStatus[] = [
  'pending',
  'generating',
  'ready',
  'failed',
  'expired',
]

function toProofExportItem(item: unknown): ProofExport | null {
  if (!isRecord(item)) return null
  const status = PROOF_EXPORT_STATUSES.find((candidate) => candidate === item.status)
  const id = readString(item, 'id')
  const createdAt = readString(item, 'createdAt')
  if (status === undefined || id === '' || createdAt === '') return null
  const filter = isRecord(item.filter) ? item.filter : {}

  return {
    createdAt,
    expiresAt: readNullableString(item, 'expiresAt'),
    failureCode: readNullableString(item, 'failureCode'),
    filter: {
      batch: typeof filter.batch === 'number' ? filter.batch : null,
      batchSize: typeof filter.batchSize === 'number' ? filter.batchSize : null,
      from: readNullableString(filter, 'from'),
      until: readNullableString(filter, 'until'),
    },
    id,
    proofCount: typeof item.proofCount === 'number' ? item.proofCount : null,
    readyAt: readNullableString(item, 'readyAt'),
    status,
  }
}

/** Pedido que não se lê sai da lista: estado desconhecido não vira linha sem rótulo. */
export function toProofExports(payload: unknown): readonly ProofExport[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return []
  return payload.data.flatMap((item: unknown) => {
    const view = toProofExportItem(item)
    return view === null ? [] : [view]
  })
}

export function toProofExport(payload: unknown): ProofExport | null {
  return isRecord(payload) ? toProofExportItem(payload.data) : null
}

/** Prévia que não se lê vira `null`: a tela não inventa total. */
export function toProofExportPreview(payload: unknown): ProofExportPreview | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null
  const data = payload.data
  const batchSize = readCount(data, 'batchSize')
  if (batchSize === 0) return null
  const rawSample: unknown[] = Array.isArray(data.sample) ? data.sample : []

  return {
    batchCount: readCount(data, 'batchCount'),
    batchSize,
    maxBatchSize: readCount(data, 'maxBatchSize') || batchSize,
    noteCount: readCount(data, 'noteCount'),
    proofCount: readCount(data, 'proofCount'),
    sample: rawSample.flatMap((item) => {
      if (!isRecord(item)) return []
      const number = readString(item, 'number')
      return number === ''
        ? []
        : [
            {
              number,
              proofCount: readCount(item, 'proofCount'),
              recipientName: readNonEmptyString(item, 'recipientName'),
              series: readString(item, 'series'),
            },
          ]
    }),
    truncated: data.truncated === true,
  }
}

export function toProofExportLink(payload: unknown): ProofExportLink | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null
  const url = readString(payload.data, 'url')
  const expiresAt = readString(payload.data, 'expiresAt')

  return url === '' || expiresAt === '' ? null : { expiresAt, url }
}

function readNonEmptyString(record: Record<string, unknown>, key: string): string | null {
  const value = readString(record, key).trim()
  return value === '' ? null : value
}

function toDeliveryCrew(value: unknown): DeliveryCrew | null {
  if (!isRecord(value)) return null
  const driverName = readNonEmptyString(value, 'driverName')
  const vehiclePlate = readNonEmptyString(value, 'vehiclePlate')

  return driverName === null && vehiclePlate === null ? null : { driverName, vehiclePlate }
}

export function toDeliveryEvents(payload: unknown): DeliveryEvents {
  const empty: DeliveryEvents = { crew: null, destination: null, events: [] }
  if (!isRecord(payload) || !isRecord(payload.data)) return empty
  const row = payload.data
  const rawEvents: unknown[] = Array.isArray(row.events) ? row.events : []
  const events = rawEvents.flatMap((item) => {
    if (!isRecord(item)) return []
    const kind = EVENT_KINDS.find((candidate) => candidate === item.kind)
    const occurredAt = readString(item, 'occurredAt')
    return kind === undefined || occurredAt === '' ? [] : [{ kind, occurredAt }]
  })
  const destination = isRecord(row.destination) ? row.destination : null
  const latitude = destination === null ? '' : readString(destination, 'latitude')
  const longitude = destination === null ? '' : readString(destination, 'longitude')

  return {
    crew: toDeliveryCrew(row.crew),
    destination: latitude === '' || longitude === '' ? null : { latitude, longitude },
    events,
  }
}

const ADDRESS_CHANGE_BLOCK_REASONS: readonly AddressChangeBlockReason[] = [
  'delivered',
  'in_transit',
  'loaded',
  'returned',
  'trip_closed',
]
const ADDRESS_CHANGE_STATUSES: readonly AddressChangeStatus[] = ['confirmed', 'pending', 'refused']

export function toAddressChangeRequest(payload: unknown): AddressChangeRequest | null {
  if (!isRecord(payload)) return null
  const status = ADDRESS_CHANGE_STATUSES.find((candidate) => candidate === payload.status)
  if (status === undefined) return null

  return {
    city: readString(payload, 'city'),
    complement: readNullableString(payload, 'complement'),
    createdAt: readString(payload, 'createdAt'),
    decidedAt: readNullableString(payload, 'decidedAt'),
    decisionNote: readNullableString(payload, 'decisionNote'),
    district: readNullableString(payload, 'district'),
    number: readString(payload, 'number'),
    postalCode: readString(payload, 'postalCode'),
    reason: readNullableString(payload, 'reason'),
    state: readString(payload, 'state'),
    status,
    street: readString(payload, 'street'),
  }
}

/**
 * Spec 348 D23: a janela é do servidor. Resposta que não se entende vira "bloqueada" sem motivo
 * conhecido (`trip_closed`), nunca "permitida": oferecer o formulário à toa termina num 409.
 */
export function toAddressChangeState(payload: unknown): AddressChangeState {
  const data = isRecord(payload) && isRecord(payload.data) ? payload.data : null
  const eligibility = data !== null && isRecord(data.eligibility) ? data.eligibility : null
  const request = data === null ? null : toAddressChangeRequest(data.request)
  if (eligibility?.allowed === true) return { blockReason: null, request }
  const reason = ADDRESS_CHANGE_BLOCK_REASONS.find((candidate) => candidate === eligibility?.reason)

  return { blockReason: reason ?? 'trip_closed', request }
}

export function toDeliverySchedule(payload: unknown): DeliverySchedule | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null
  const row = payload.data

  return {
    divergedAt: readNullableString(row, 'divergedAt'),
    notes: readString(row, 'notes'),
    protocol: readString(row, 'protocol'),
    scheduledAt: readNullableString(row, 'scheduledAt'),
    status: readString(row, 'status'),
  }
}

function toChargeBatchItem(row: Record<string, unknown>): ChargeBatchItem {
  return {
    amount: readString(row, 'amount'),
    chargedOn: readString(row, 'chargedOn'),
    chargeType: readString(row, 'chargeType'),
    clientName: readString(row, 'clientName'),
    id: readString(row, 'id'),
    notes: readString(row, 'notes'),
    rejectionReason: readString(row, 'rejectionReason'),
    status: readString(row, 'status'),
  }
}

function toChargeBatch(row: Record<string, unknown>): ChargeBatch | null {
  if (!isRecord(row.batch)) return null
  const batch = row.batch

  return {
    batch: {
      closedAt: readString(batch, 'closedAt'),
      id: readString(batch, 'id'),
      periodEnd: readString(batch, 'periodEnd'),
      periodStart: readString(batch, 'periodStart'),
      status: readString(batch, 'status'),
      totalAmount: readString(batch, 'totalAmount'),
    },
    items: Array.isArray(row.items) ? row.items.filter(isRecord).map(toChargeBatchItem) : [],
    itemsTotal: readString(row, 'itemsTotal'),
  }
}

export function toChargeBatches(payload: unknown): readonly ChargeBatch[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return []

  return payload.data
    .filter(isRecord)
    .map(toChargeBatch)
    .filter((batch): batch is ChargeBatch => batch !== null)
}

export function toSingleChargeBatch(payload: unknown): ChargeBatch | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null

  return toChargeBatch(payload.data)
}

function readBoolean(record: Record<string, unknown>, key: string): boolean {
  return record[key] === true
}

function readNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key]
  return typeof value === 'number' ? value : 0
}

const OCCURRENCE_DECISION_KINDS: readonly OccurrenceDecisionKind[] = [
  'goods_paid',
  'other',
  'redelivery_authorized',
]

function toOccurrenceDecisionKind(value: unknown): OccurrenceDecisionKind | null {
  return typeof value === 'string' &&
    (OCCURRENCE_DECISION_KINDS as readonly string[]).includes(value)
    ? (value as OccurrenceDecisionKind)
    : null
}

function toOccurrenceAttachment(row: Record<string, unknown>): OccurrenceAttachment {
  return {
    downloadUrl: readNullableString(row, 'downloadUrl'),
    expired: readBoolean(row, 'expired'),
    id: readString(row, 'id'),
    position: readNumber(row, 'position'),
    thumbnailUrl: readNullableString(row, 'thumbnailUrl'),
  }
}

/** O formato da `public_ref` na API; qualquer outra coisa não vira caminho de requisição. */
const CONVERSATION_REF_PATTERN = /^[A-Za-z0-9_-]{22,64}$/u

function readConversationRef(value: unknown): string | null {
  return typeof value === 'string' && CONVERSATION_REF_PATTERN.test(value) ? value : null
}

function toOccurrence(row: Record<string, unknown>): Occurrence {
  return {
    attachments: Array.isArray(row.attachments)
      ? row.attachments.filter(isRecord).map(toOccurrenceAttachment)
      : [],
    caseStatus: readString(row, 'caseStatus'),
    conversationRef: readConversationRef(row.conversationRef),
    conversationUnreadCount: readNumber(row, 'conversationUnreadCount'),
    decidedAt: readNullableString(row, 'decidedAt'),
    decisionKind: toOccurrenceDecisionKind(row.decisionKind),
    deliveredToDriverAt: readNullableString(row, 'deliveredToDriverAt'),
    firstResponseAt: readNullableString(row, 'firstResponseAt'),
    occurrenceId: readString(row, 'occurrenceId'),
    occurrenceTypeName: readString(row, 'occurrenceTypeName'),
    openedAt: readString(row, 'openedAt'),
    resolvedAt: readNullableString(row, 'resolvedAt'),
    stage: readString(row, 'stage'),
  }
}

export function toOccurrences(payload: unknown): readonly Occurrence[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return []

  return payload.data.filter(isRecord).map(toOccurrence)
}

export function toOccurrenceDecisionResult(payload: unknown): OccurrenceDecisionResult | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null
  const row = payload.data
  const kind = row.kind
  if (kind !== 'changed' && kind !== 'unchanged') return null

  return { kind, status: readString(row, 'status') }
}

const CONVERSATION_CHANNELS: readonly PortalConversationChannel[] = ['email', 'portal', 'whatsapp']

/** Spec 183 T702b: campo a campo — o id que viesse a mais não chega à tela. */
function toConversationAttachments(value: unknown): PortalConversationAttachment[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecord).flatMap((row) => {
    const { contentType, fileName, sizeBytes, url } = row
    return typeof contentType === 'string' &&
      typeof fileName === 'string' &&
      typeof sizeBytes === 'number' &&
      typeof url === 'string'
      ? [{ contentType, fileName, sizeBytes, url }]
      : []
  })
}

function toConversationMessage(row: Record<string, unknown>): PortalConversationMessage | null {
  const { channel, side } = row
  if (side !== 'carrier' && side !== 'contractor') return null
  if (!CONVERSATION_CHANNELS.includes(channel as PortalConversationChannel)) return null
  return {
    attachments: toConversationAttachments(row.attachments),
    body: readString(row, 'body'),
    channel: channel as PortalConversationChannel,
    createdAt: readString(row, 'createdAt'),
    mine: readBoolean(row, 'mine'),
    side,
  }
}

/**
 * Spec 183 T653: a conversa lida campo a campo — o que a API mandar a mais (id, autor) não chega à
 * tela, e mensagem de lado ou canal desconhecido fica de fora em vez de ser adivinhada.
 */
export function toConversation(payload: unknown): PortalConversation {
  if (!isRecord(payload) || !isRecord(payload.data)) return { messages: [], unreadCount: 0 }
  const row = payload.data
  const messages = Array.isArray(row.messages)
    ? row.messages.filter(isRecord).flatMap((item) => toConversationMessage(item) ?? [])
    : []
  return { messages, unreadCount: readNumber(row, 'unreadCount') }
}

const PICKUP_STATUSES: ReadonlySet<string> = new Set([
  'accepted',
  'canceled',
  'done',
  'expired',
  'refused',
  'requested',
  'scheduled',
])

function toPickupAddress(value: unknown): PickupRequestAddress {
  const row = isRecord(value) ? value : {}
  return {
    city: readString(row, 'city'),
    cityIbgeCode: readNullableString(row, 'cityIbgeCode'),
    complement: readNullableString(row, 'complement'),
    district: readString(row, 'district'),
    number: readString(row, 'number'),
    postalCode: readString(row, 'postalCode'),
    state: readString(row, 'state'),
    street: readString(row, 'street'),
  }
}

/** Spec 339: linha que não tem id ou estado conhecido é descartada, não adivinhada. */
export function toPickupRequest(row: unknown): PickupRequest | null {
  if (!isRecord(row)) return null
  const status = readString(row, 'status')
  const id = readString(row, 'id')
  if (id === '' || !PICKUP_STATUSES.has(status)) return null
  return {
    accessNotes: readNullableString(row, 'accessNotes'),
    acceptedWindowEnd: readNullableString(row, 'acceptedWindowEnd'),
    acceptedWindowStart: readNullableString(row, 'acceptedWindowStart'),
    cargoDescription: readString(row, 'cargoDescription'),
    cargoValue: readNullableString(row, 'cargoValue'),
    createdAt: readString(row, 'createdAt'),
    decisionNote: readNullableString(row, 'decisionNote'),
    destination: toPickupAddress(row.destination),
    destinationContactName: readNullableString(row, 'destinationContactName'),
    destinationContactPhone: readNullableString(row, 'destinationContactPhone'),
    expiresAt: readString(row, 'expiresAt'),
    id,
    kind: row.kind === 'delivery' ? 'delivery' : 'pickup',
    origin: toPickupAddress(row.origin),
    originContactName: readNullableString(row, 'originContactName'),
    originContactPhone: readNullableString(row, 'originContactPhone'),
    scheduled: row.scheduled === true,
    status: status as PickupRequestStatus,
    volumes: typeof row.volumes === 'number' ? row.volumes : 0,
    weightKg: readString(row, 'weightKg'),
    windowEnd: readString(row, 'windowEnd'),
    windowStart: readString(row, 'windowStart'),
  }
}

export function toPickupRequests(payload: unknown): readonly PickupRequest[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return []
  return payload.data.flatMap((row) => {
    const parsed = toPickupRequest(row)
    return parsed === null ? [] : [parsed]
  })
}

export function toSinglePickupRequest(payload: unknown): PickupRequest | null {
  return isRecord(payload) ? toPickupRequest(payload.data) : null
}

/** Spec 348 T10. Resposta que não bate com o contrato é erro: perfil vazio esconderia o defeito. */
export function toPortalProfile(payload: unknown): PortalProfile {
  const data = isRecord(payload) ? payload.data : undefined
  if (!isRecord(data) || !Array.isArray(data.companies)) {
    throw new Error('PROFILE_RESPONSE_INVALID')
  }

  return {
    chatAuthorized: typeof data.chatAuthorized === 'boolean' ? data.chatAuthorized : null,
    companies: data.companies.filter(isRecord).map((row) => ({
      displayName: readString(row, 'displayName'),
      taxId: readString(row, 'taxId'),
    })),
  }
}

const WHATSAPP_STATUSES: readonly WhatsAppPhoneStatus[] = ['expired', 'none', 'pending', 'verified']

function readOptionalString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

export function toWhatsAppPhoneState(payload: unknown): WhatsAppPhoneState {
  const data = isRecord(payload) ? payload.data : undefined
  const status = isRecord(data) ? (data.status as WhatsAppPhoneStatus) : undefined
  if (!isRecord(data) || status === undefined || !WHATSAPP_STATUSES.includes(status)) {
    throw new Error('WHATSAPP_RESPONSE_INVALID')
  }

  return {
    expiresAt: readOptionalString(data, 'expiresAt'),
    phone: readOptionalString(data, 'phone'),
    registeredPhone: readOptionalString(data, 'registeredPhone'),
    status,
    verifiedAt: readOptionalString(data, 'verifiedAt'),
  }
}

export function toWhatsAppVerification(payload: unknown): WhatsAppVerification {
  const data = isRecord(payload) ? payload.data : undefined
  if (
    !isRecord(data) ||
    typeof data.code !== 'string' ||
    typeof data.companyNumber !== 'string' ||
    typeof data.expiresAt !== 'string'
  ) {
    throw new Error('WHATSAPP_RESPONSE_INVALID')
  }

  return { code: data.code, companyNumber: data.companyNumber, expiresAt: data.expiresAt }
}

const SAVED_CONNECTORS: readonly string[] = ['and', 'or']
const SAVED_OPERATORS: readonly string[] = [
  'contains',
  'eq',
  'gt',
  'gte',
  'lt',
  'lte',
  'neq',
  'notContains',
]

function toSavedFilterItem(item: unknown): SavedProofFilter | null {
  if (!isRecord(item) || !isRecord(item.advanced) || !isRecord(item.simple)) return null
  const advanced = item.advanced
  if (!SAVED_CONNECTORS.includes(readString(advanced, 'connector'))) return null
  if (!Array.isArray(advanced.groups)) return null
  const groups: SavedProofFilter['advanced']['groups'][number][] = []
  for (const group of advanced.groups as unknown[]) {
    if (!isRecord(group) || !Array.isArray(group.conditions)) return null
    if (!SAVED_CONNECTORS.includes(readString(group, 'connector'))) return null
    const conditions: SavedProofFilter['advanced']['groups'][number]['conditions'][number][] = []
    for (const condition of group.conditions as unknown[]) {
      if (!isRecord(condition)) return null
      const field = readString(condition, 'field')
      const operator = readString(condition, 'operator')
      if (!(field in ADVANCED_FIELD_TYPE) || !SAVED_OPERATORS.includes(operator)) return null
      conditions.push({
        field: field as AdvancedFilterField,
        operator: operator as AdvancedFilterOperator,
        value: readString(condition, 'value'),
      })
    }
    groups.push({ conditions, connector: readString(group, 'connector') as 'and' | 'or' })
  }
  const simple = item.simple
  const amountOperator = readString(simple, 'amountOperator')
  const id = readString(item, 'id')
  const name = readString(item, 'name')
  if (id === '' || name === '' || !SAVED_OPERATORS.includes(amountOperator)) return null
  return {
    advanced: { connector: readString(advanced, 'connector') as 'and' | 'or', groups },
    id,
    mode: item.mode === 'advanced' ? 'advanced' : 'simple',
    name,
    numberFrom: readString(item, 'numberFrom'),
    numberTo: readString(item, 'numberTo'),
    simple: {
      amountOperator: amountOperator as AdvancedFilterOperator,
      amountValue: readString(simple, 'amountValue'),
      contractor: readString(simple, 'contractor'),
      emitterName: readString(simple, 'emitterName'),
      emitterTaxId: readString(simple, 'emitterTaxId'),
      issuedFrom: readString(simple, 'issuedFrom'),
      issuedTo: readString(simple, 'issuedTo'),
      recipientCity: readString(simple, 'recipientCity'),
      recipientName: readString(simple, 'recipientName'),
      recipientState: readString(simple, 'recipientState'),
    },
  }
}

/** Filtro salvo que não se lê sai da lista: nunca derruba o modal nem aplica filtro pela metade. */
export function toSavedProofFilters(payload: unknown): readonly SavedProofFilter[] {
  if (!isRecord(payload) || !isRecord(payload.data) || !Array.isArray(payload.data.filters))
    return []
  return (payload.data.filters as unknown[]).flatMap((item) => {
    const filter = toSavedFilterItem(item)
    return filter === null ? [] : [filter]
  })
}
