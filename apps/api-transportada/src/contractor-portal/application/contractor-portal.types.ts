/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { ContractorDeliveryBreakdowns } from './contractor-delivery-breakdown.types.js'
import type {
  ContractorOccurrenceStages,
  ContractorRecipientDwell,
} from './contractor-delivery-timing.types.js'
import type {
  ContractorCoverageCity,
  ContractorServedRecipients,
  ListContractorServedRecipientsFilter,
} from './contractor-recommendation.types.js'
import type { ContractorDeliveryStatusFilter } from '../infrastructure/contractor-delivery-stage.support.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorDeliveryRoute } from '../domain/contractor-delivery-route.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import type { ContractorVehicleCategory } from '../domain/contractor-vehicle-category.policy.js'

/**
 * ADR-0050 §4: o **payload mínimo**. Aqui não entra id de viagem, id de vínculo, nome de motorista,
 * placa, valor de frete nem documento de terceiro — o contratante acompanha a carga dele, e cada
 * campo a mais é um campo que vaza a operação da transportadora para fora dela.
 *
 * `separationStatus` e `tripStatus` são nulos enquanto a nota não entrou em viagem: nota importada
 * e ainda parada é estado legítimo, e é o que o portal chama de "recebida".
 */
/** Onde e quando foi o último evento da viagem com coordenada (decisão do dono, 03/12/2026). */
export type ContractorDeliveryLastEvent = {
  readonly kind: string
  readonly latitude: string
  readonly longitude: string
  readonly occurredAt: string | null
}

export type ContractorDelivery = {
  readonly accessKey: string
  /**
   * Minutos de "cheguei → entreguei" pelos eventos do motorista — a mesma base do Resumo; nulo sem par de
   * eventos, com a baixa antes da chegada ou com os dois gravados juntos.
   */
  readonly arrivalToDeliveryMinutes: number | null
  /** Chegada do motorista à parada (`trip_stops.arrived_at`); nulo antes dela. */
  readonly arrivedAt: string | null
  /** Quando a nota foi separada; nulo antes disso. */
  readonly separatedAt: string | null
  readonly deliveredAt: string | null
  readonly destinationCity: string | null
  /** Coordenada do endereço de entrega (geocodificado), quando a parada já existe. */
  readonly destinationPoint: { readonly latitude: string; readonly longitude: string } | null
  readonly destinationState: string | null
  readonly documentId: string
  readonly estimatedArrivalAt: string | null
  readonly issuedAt: string
  readonly lastEvent: ContractorDeliveryLastEvent | null
  /** Quando a nota foi carregada: base da previsão estimada quando a parada não tem previsão. */
  readonly loadedAt: string | null
  /** Valor total da NF-e (decimal em texto), a mercadoria do próprio cliente — nunca o frete. */
  readonly totalValue: string
  readonly number: string
  readonly recipientName: string | null
  readonly returnReason: string | null
  readonly separationStatus: string | null
  readonly series: string
  readonly tripStatus: string | null
  /** Só a categoria do veículo da viagem (ícone do mapa); nunca placa nem outro dado do veículo. */
  readonly vehicleCategory: ContractorVehicleCategory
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
  /** Quem leva a nota: o motorista principal da viagem e a placa do veículo. Nulo fora de viagem. */
  readonly crew: { readonly driverName: string | null; readonly vehiclePlate: string | null } | null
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

/** Média de uma etapa em horas; `null` quando nenhuma nota do período tem os dois carimbos. */
export type ContractorStageDuration = {
  readonly hours: number | null
  readonly samples: number
}

export type ContractorDeliveryDay = { readonly day: string; readonly delivered: number }

/** Previsão de conclusão das notas em aberto (a caminho e em separação). */
export type ContractorDeliveryForecast = {
  /** Última conclusão prevista entre as notas em aberto, ISO; `null` sem base de cálculo. */
  readonly completesBy: string | null
  readonly open: number
  /** Notas cuja previsão já passou e seguem em aberto. */
  readonly overdue: number
  /** Tempo médio que falta, em horas, para as que ainda estão no prazo previsto. */
  readonly remainingHours: number | null
  readonly withForecast: number
}

export type ContractorDeliveryTimes = {
  readonly daily: readonly ContractorDeliveryDay[]
  readonly forecast: ContractorDeliveryForecast
  /** Entregues até a previsão da parada, entre as que tinham previsão (`withEstimate`). */
  readonly onTime: number
  readonly stages: {
    readonly arrivedToDelivered: ContractorStageDuration
    readonly issuedToDelivered: ContractorStageDuration
    readonly issuedToSeparated: ContractorStageDuration
    readonly loadedToArrived: ContractorStageDuration
    readonly loadedToDelivered: ContractorStageDuration
    readonly separatedToLoaded: ContractorStageDuration
  }
  /** Soma do valor das notas do período (decimal em texto): todas, entregues e a caminho. */
  readonly value: { readonly delivered: string; readonly inTransit: string; readonly total: string }
  readonly withEstimate: number
}

export type ContractorDeliverySummary = ContractorDeliverySummaryCounts & {
  /** Ocorrências das notas dele abertas no período, por tipo (total, resolvidas e tempo médio até resolver). */
  readonly occurrencesByType: readonly {
    readonly averageResolutionHours: number | null
    readonly resolved: number
    readonly total: number
    readonly totalValue: string
    readonly typeName: string
  }[]
  readonly openOccurrences: number
  readonly times: ContractorDeliveryTimes
  readonly period: { readonly from: string; readonly until: string }
}

export type ContractorDeliveryPage = {
  readonly deliveries: readonly ContractorDelivery[]
  /** Nulo na última página. */
  readonly nextCursor: string | null
}

export type ContractorPortalRepositoryPort = {
  listCoverageCities(input: {
    readonly context: CompanyContext
    readonly now: Date
    readonly scope: ContractorScope
  }): Promise<readonly ContractorCoverageCity[]>
  listServedRecipients(input: {
    readonly context: CompanyContext
    readonly filter: ListContractorServedRecipientsFilter
    readonly inactiveDays: number
    readonly now: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<ContractorServedRecipients>
  listDeliveryRoutes(input: {
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<readonly ContractorDeliveryRoute[]>
  summarizeBreakdowns(input: {
    readonly context: CompanyContext
    readonly inactiveDays: number
    readonly now: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<ContractorDeliveryBreakdowns>
  summarizeOccurrenceStages(input: {
    readonly context: CompanyContext
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<ContractorOccurrenceStages>
  summarizeRecipientDwell(input: {
    readonly context: CompanyContext
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<ContractorRecipientDwell>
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
    readonly now: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
    readonly search?: string | undefined
    readonly status?: ContractorDeliveryStatusFilter | undefined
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
