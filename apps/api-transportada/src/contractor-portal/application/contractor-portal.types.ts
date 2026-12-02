/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'

/**
 * ADR-0050 §4: o **payload mínimo**. Aqui não entra id de viagem, id de vínculo, nome de motorista,
 * placa, valor de frete nem documento de terceiro — o contratante acompanha a carga dele, e cada
 * campo a mais é um campo que vaza a operação da transportadora para fora dela.
 *
 * `separationStatus` e `tripStatus` são nulos enquanto a nota não entrou em viagem: nota importada
 * e ainda parada é estado legítimo, e é o que o portal chama de "recebida".
 */
export type ContractorDelivery = {
  readonly accessKey: string
  readonly deliveredAt: string | null
  readonly destinationCity: string | null
  readonly destinationState: string | null
  readonly documentId: string
  readonly estimatedArrivalAt: string | null
  readonly issuedAt: string
  readonly number: string
  readonly recipientName: string | null
  readonly returnReason: string | null
  readonly separationStatus: string | null
  readonly series: string
  readonly tripStatus: string | null
}

/**
 * Spec 340 D4: os marcos da entrega, numa **lista fechada**. A coordenada é a da **parada de destino**
 * (a do endereço geocodificado), nunca a de quem dirige; sem placa, motorista, valor nem trajeto.
 */
export const CONTRACTOR_DELIVERY_EVENT_KINDS = [
  'received',
  'separated',
  'loaded',
  'en_route',
  'arrived',
  'delivered',
  'returned',
] as const

export type ContractorDeliveryEventKind = (typeof CONTRACTOR_DELIVERY_EVENT_KINDS)[number]

export type ContractorDeliveryEvent = {
  readonly kind: ContractorDeliveryEventKind
  readonly occurredAt: string
}

export type ContractorDeliveryEvents = {
  readonly destination: { readonly latitude: string; readonly longitude: string } | null
  readonly events: readonly ContractorDeliveryEvent[]
}

export type ContractorScheduleTarget = {
  /** Nulo enquanto a parada não foi reconciliada — a nota está na viagem, a parada ainda não. */
  readonly stopId: string | null
  readonly tripId: string
}

/** Posição da última nota entregue: a próxima página começa logo depois dela. */
export type ContractorDeliveryPosition = {
  readonly accessKey: string
  readonly issuedAt: string
  readonly rank: number
}

/** Contagens do período, calculadas no banco sobre todas as notas do contratante. */
export type ContractorDeliverySummaryCounts = {
  readonly delivered: number
  readonly inTransit: number
  readonly late: number
  readonly returned: number
  readonly total: number
  readonly waiting: number
}

export type ContractorDeliverySummary = ContractorDeliverySummaryCounts & {
  readonly openOccurrences: number
  readonly period: { readonly from: string; readonly until: string }
}

export type ContractorDeliveryPage = {
  readonly deliveries: readonly ContractorDelivery[]
  /** Nulo na última página. */
  readonly nextCursor: string | null
}

export type ContractorPortalRepositoryPort = {
  summarizeDeliveries(input: {
    readonly context: CompanyContext
    readonly now: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<ContractorDeliverySummary>
  listDeliveryPage(input: {
    readonly after: ContractorDeliveryPosition | undefined
    readonly context: CompanyContext
    readonly limit: number
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<{
    readonly deliveries: readonly ContractorDelivery[]
    readonly last: ContractorDeliveryPosition | undefined
  }>
  /** `null` quando a chave não é de nota dele, não existe, ou a nota ainda não entrou em viagem. */
  findScheduleTarget(input: {
    readonly accessKey: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<ContractorScheduleTarget | null>
  /** `null` quando a chave não é de nota dele ou não existe — as duas respondem igual. */
  listDeliveryEvents(input: {
    readonly accessKey: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<ContractorDeliveryEvents | null>
  isBatchWithinScope(input: {
    readonly batchId: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<boolean>
  listBatchIds(input: {
    readonly context: CompanyContext
    readonly limit: number
    readonly scope: ContractorScope
  }): Promise<readonly string[]>
  listDeliveries(input: {
    readonly context: CompanyContext
    readonly limit: number
    readonly scope: ContractorScope
  }): Promise<readonly ContractorDelivery[]>
  resolveScope(input: { readonly context: CompanyContext }): Promise<ContractorScope>
}
