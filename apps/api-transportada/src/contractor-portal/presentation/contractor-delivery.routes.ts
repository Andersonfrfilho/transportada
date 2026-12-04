/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * ADR-0050 §4: **o servidor decide o que é do cliente.** A rota não recebe id de nada — nem de nota,
 * nem de viagem, nem de contratante —, e por isso não existe BOLA a testar aqui: não há objeto que o
 * cliente possa nomear.
 */
import {
  isContractorDeliveryStatusFilter,
  type ContractorDeliveryStatusFilter,
} from '../infrastructure/contractor-delivery-stage.support.js'
import { z } from 'zod'

import { defineRoute } from '../../http/router.service.js'
import { parseBody } from '../../http/request-parsing.service.js'
import { CHAVE_PATTERN } from '../../shared/tax-id.service.js'
import { HTTP_ERROR } from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import type { TripStopSchedule } from '../../delivery-clients/application/trip-stop-schedule.use-case.js'
import type { TripLocationPing } from '../../trips/application/trip-location.port.js'
import { API_CLIENT_DELIVERIES_PATH, JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type {
  ContractorDelivery,
  ContractorDeliveryEvents,
  ContractorDeliveryPage,
  ContractorDeliveryPosition,
  ContractorDeliverySummary,
} from '../application/contractor-portal.types.js'
import { decodeContractorDeliveryCursor } from '../domain/contractor-delivery-cursor.policy.js'
import {
  resolveContractorDeliveryPeriod,
  type ContractorDeliveryPeriod,
} from '../domain/contractor-delivery-period.policy.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const

/** Busca por número, destinatário ou cidade: texto curto, nunca uma consulta inteira. */
const MAX_SEARCH_LENGTH = 80
const DELIVERY_SUMMARY_PATH = '/client/me/delivery-summary'
const DEPOT_POINT_PATH = '/client/me/depot-point'
const DELIVERY_SCHEDULE_PATH = `${API_CLIENT_DELIVERIES_PATH}/:accessKey/schedule`
const DELIVERY_EVENTS_PATH = `${API_CLIENT_DELIVERIES_PATH}/:accessKey/events`
const DELIVERY_LOCATION_PATH = `${API_CLIENT_DELIVERIES_PATH}/:accessKey/location`

/**
 * O contratante confirma a janela dele ou recusa a data — `pending` e `requested` são movimentos da
 * transportadora (é ela que pede), e oferecê-los aqui deixaria o portal escrever pendência em nome
 * de quem deveria resolvê-la.
 */
const CLIENT_SCHEDULE_STATUSES = ['confirmed', 'refused'] as const

const scheduleSchema = z
  .object({
    notes: z.string().trim().max(2000).optional(),
    /** O protocolo é o número que o sistema do cliente devolve — e ele viaja até o motorista. */
    protocol: z.string().trim().max(100).optional(),
    scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
    status: z.enum(CLIENT_SCHEDULE_STATUSES),
  })
  .strict()

export type ContractorDepotPoint = {
  readonly latitude: number
  readonly longitude: number
}

export type ContractorDeliveryRoutesDependencies = {
  /** Onde a carga fica antes de sair: o barracão da empresa geocodificado, ou `null` sem coordenada. */
  readonly readDepotPoint: {
    execute(input: { readonly context: CompanyContext }): Promise<ContractorDepotPoint | null>
  }
  readonly readDeliveryEvents: {
    execute(input: {
      readonly accessKey: string
      readonly context: CompanyContext
    }): Promise<ContractorDeliveryEvents>
  }
  readonly readDeliveryLocation: {
    execute(input: {
      readonly accessKey: string
      readonly context: CompanyContext
    }): Promise<TripLocationPing | null>
  }
  readonly scheduleDelivery: {
    execute(input: {
      readonly accessKey: string
      readonly context: CompanyContext
      readonly values: {
        readonly notes: string
        readonly protocol: string
        readonly scheduledAt: string | null
        readonly status: (typeof CLIENT_SCHEDULE_STATUSES)[number]
      }
    }): Promise<TripStopSchedule>
  }
  readonly listDeliveries: {
    execute(input: {
      readonly after: ContractorDeliveryPosition | undefined
      readonly context: CompanyContext
      readonly search?: string | undefined
      readonly status?: ContractorDeliveryStatusFilter | undefined
      readonly period: ContractorDeliveryPeriod
    }): Promise<ContractorDeliveryPage>
  }
  readonly readDeliverySummary: {
    execute(input: {
      readonly context: CompanyContext
      readonly period: ContractorDeliveryPeriod
    }): Promise<ContractorDeliverySummary>
  }
}

export function createContractorDeliveryRoutes(
  dependencies: ContractorDeliveryRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{
      readonly after: ContractorDeliveryPosition | undefined
      readonly period: ContractorDeliveryPeriod
      readonly search: string | undefined
      readonly status: ContractorDeliveryStatusFilter | undefined
    }>({
      async handle({ context, input }): Promise<Response> {
        const page = await dependencies.listDeliveries.execute({
          after: input.after,
          context: context.scope,
          period: input.period,
          search: input.search,
          status: input.status,
        })

        return new Response(
          JSON.stringify({
            data: page.deliveries.map(serialize),
            pagination: { nextCursor: page.nextCursor },
          }),
          { headers: { 'content-type': JSON_CONTENT_TYPE }, status: 200 },
        )
      },
      method: 'GET',
      /** Período, cursor, situação e busca são tudo o que a query aceita; documento e filtro de dono nunca. */
      parse: ({ request }) => {
        const query = new URL(request.url).searchParams
        const cursor = query.get('cursor')
        const after = cursor === null ? undefined : decodeContractorDeliveryCursor(cursor)
        if (cursor !== null && after === null) throw new ApiError(HTTP_ERROR.invalidRequest)
        return {
          after: after ?? undefined,
          period: parseContractorPeriod(query),
          ...parseContractorDeliveryFilter(query),
        }
      },
      pathname: API_CLIENT_DELIVERIES_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        const point = await dependencies.readDepotPoint.execute({ context: context.scope })

        return new Response(
          JSON.stringify({
            data: {
              point:
                point === null
                  ? null
                  : { latitude: String(point.latitude), longitude: String(point.longitude) },
            },
          }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: () => ({}),
      pathname: DEPOT_POINT_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{ readonly period: ContractorDeliveryPeriod }>({
      async handle({ context, input }): Promise<Response> {
        const summary = await dependencies.readDeliverySummary.execute({
          context: context.scope,
          period: input.period,
        })

        return new Response(JSON.stringify({ data: summary }), {
          headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
          status: 200,
        })
      },
      method: 'GET',
      parse: ({ request }) => ({
        period: parseContractorPeriod(new URL(request.url).searchParams),
      }),
      pathname: DELIVERY_SUMMARY_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{
      readonly accessKey: string
      readonly values: {
        readonly notes: string
        readonly protocol: string
        readonly scheduledAt: string | null
        readonly status: (typeof CLIENT_SCHEDULE_STATUSES)[number]
      }
    }>({
      async handle({ context, input }): Promise<Response> {
        const schedule = await dependencies.scheduleDelivery.execute({
          accessKey: input.accessKey,
          context: context.scope,
          values: input.values,
        })

        return new Response(JSON.stringify({ data: serializeSchedule(schedule) }), {
          headers: { 'content-type': JSON_CONTENT_TYPE },
          status: 200,
        })
      },
      method: 'POST',
      async parse({ pathParameters, request }) {
        const body = await parseBody(scheduleSchema, request)

        return {
          accessKey: parseContractorAccessKey(pathParameters.accessKey ?? ''),
          values: {
            notes: body.notes ?? '',
            protocol: body.protocol ?? '',
            scheduledAt: body.scheduledAt ?? null,
            status: body.status,
          },
        }
      },
      /** A chave de acesso não é UUID: o roteador só entrega segmento livre em `opaque`. */
      pathParameterFormat: 'opaque',
      pathname: DELIVERY_SCHEDULE_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{ readonly accessKey: string }>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.readDeliveryEvents.execute({
          accessKey: input.accessKey,
          context: context.scope,
        })

        /** Lista fechada: tipo e hora de cada marco, a parada de destino e quem leva (motorista e placa). */
        return new Response(
          JSON.stringify({
            data: {
              crew: result.crew,
              destination: result.destination,
              events: result.events.map((event) => ({
                kind: event.kind,
                occurredAt: event.occurredAt,
              })),
            },
          }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        accessKey: parseContractorAccessKey(pathParameters.accessKey ?? ''),
      }),
      pathParameterFormat: 'opaque',
      pathname: DELIVERY_EVENTS_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{ readonly accessKey: string }>({
      async handle({ context, input }): Promise<Response> {
        const ping = await dependencies.readDeliveryLocation.execute({
          accessKey: input.accessKey,
          context: context.scope,
        })

        /**
         * Sem rastro é `data: null`, não `404`: a chave é dele e existe — o que não existe é posição
         * agora. Responder ausência de recurso faria a tela dizer "nota não encontrada" para uma
         * nota que ela acabou de listar.
         */
        return new Response(JSON.stringify({ data: ping }), {
          headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
          status: 200,
        })
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        accessKey: parseContractorAccessKey(pathParameters.accessKey ?? ''),
      }),
      pathParameterFormat: 'opaque',
      pathname: DELIVERY_LOCATION_PATH,
      policy: TRACK_POLICY,
    }),
  ]
}

/**
 * O agendamento devolve o que o contratante precisa conferir — data, protocolo e situação. O id da
 * parada e o da viagem ficam de fora pelo mesmo motivo de sempre.
 */
function serializeSchedule(schedule: TripStopSchedule): Record<string, unknown> {
  return {
    divergedAt: schedule.divergedAt,
    notes: schedule.notes,
    protocol: schedule.protocol,
    scheduledAt: schedule.scheduledAt,
    status: schedule.status,
  }
}

export function parseContractorPeriod(query: URLSearchParams): ContractorDeliveryPeriod {
  const period = resolveContractorDeliveryPeriod(
    { from: query.get('from') ?? undefined, to: query.get('to') ?? undefined },
    new Date(),
  )
  if (period === null) throw new ApiError(HTTP_ERROR.invalidRequest)

  return period
}

/** Situação (`status`) e busca (`q`, até 80 caracteres) da lista; o PDF de comprovantes usa o mesmo. */
export function parseContractorDeliveryFilter(query: URLSearchParams): {
  readonly search: string | undefined
  readonly status: ContractorDeliveryStatusFilter | undefined
} {
  const status = query.get('status')
  if (status !== null && !isContractorDeliveryStatusFilter(status)) {
    throw new ApiError(HTTP_ERROR.invalidRequest)
  }
  const search = query.get('q')?.trim() ?? ''
  if (search.length > MAX_SEARCH_LENGTH) throw new ApiError(HTTP_ERROR.invalidRequest)
  return { search: search === '' ? undefined : search, status: status ?? undefined }
}

/** Canonicaliza antes de conferir, como a listagem de notas: a etiqueta chega na caixa que imprimiu. */
export function parseContractorAccessKey(value: string): string {
  const accessKey = value.trim().toUpperCase()
  if (!CHAVE_PATTERN.test(accessKey)) throw new ApiError(HTTP_ERROR.invalidRequest)

  return accessKey
}

/**
 * O **payload mínimo**, e ele é uma lista fechada por escolha. O que fica de fora, e por quê:
 *
 * - **id interno** de nota, de viagem e de vínculo — a chave de acesso já identifica a nota para
 *   quem é dono dela, e um UUID nosso na mão do cliente é um identificador para ele tentar em outra
 *   rota no dia em que alguma aceitar id;
 * - **motorista, placa e roteiro** — é a operação da transportadora, não a carga do cliente. Saber
 *   que a mesma carreta leva a carga do concorrente é informação comercial de graça;
 * - **valor de frete** — o que o contratante paga está na fatura dele, não no acompanhamento.
 *
 * O valor **da nota** (a mercadoria dele) e a posição do último evento da viagem entram por decisão
 * do dono em 03/12/2026: o cliente acompanha quanto está na estrada e onde a carga foi vista.
 */
function serialize(delivery: ContractorDelivery): Record<string, unknown> {
  return {
    accessKey: delivery.accessKey,
    arrivalToDeliveryMinutes: delivery.arrivalToDeliveryMinutes,
    arrivedAt: delivery.arrivedAt,
    deliveredAt: delivery.deliveredAt,
    destinationCity: delivery.destinationCity,
    destinationPoint: delivery.destinationPoint,
    destinationState: delivery.destinationState,
    estimatedArrivalAt: delivery.estimatedArrivalAt,
    issuedAt: delivery.issuedAt,
    lastEvent: delivery.lastEvent,
    loadedAt: delivery.loadedAt,
    separatedAt: delivery.separatedAt,
    totalValue: delivery.totalValue,
    number: delivery.number,
    recipientName: delivery.recipientName,
    returnReason: delivery.returnReason,
    separationStatus: delivery.separationStatus,
    series: delivery.series,
    tripStatus: delivery.tripStatus,
    vehicleCategory: delivery.vehicleCategory,
  }
}
