/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 164 T10/T11: as duas rotas do portal — `GET /client/me/occurrences` (`deliveries.track`,
 * quem acompanha a carga também enxerga a tratativa) e `POST /client/me/occurrences/:id/decision`
 * (`occurrences.decide`). `cache-control: no-store` nas duas, e a serialização é campo a campo — o
 * rodapé de `plan.md` da spec 164 lista o que nunca sai daqui: `actor_user_id`,
 * `on_behalf_of_driver_id`, `channel`, qualquer id interno (`tripId`/`stopId`/`tripDocumentId`/
 * `occurrenceTypeId`), `bucket`/`objectKey`, `redelivery_policy`/`redelivery_application`,
 * `decided_by_user_id` e o histórico de eventos.
 *
 * RF13: sem a nota, os itens e a observação o contratante não tem como decidir — a listagem
 * acrescenta `nfe` (número/série/chave, o mesmo recorte que o resto do portal já expõe), `items`
 * (código, descrição e quantidade dos produtos apontados; lista vazia é a nota inteira) e `note`.
 *
 * Revisão de segurança da spec 164: as duas rotas não tinham teto — `GET` percorre até 50
 * ocorrências por chamada e lê anexo/assina URL de cada uma, amplificação de mais de cem consultas
 * por requisição. Primeiras rotas do portal com `rateLimit` (nenhuma tinha antes desta spec);
 * molde de `occurrence-case.routes.ts`, mas em dois baldes — decidir é raro e escreve estado.
 */
import { z } from 'zod'

import { defineRoute } from '../../http/router.service.js'
import { parseBody, parseUuidPathIdentifier } from '../../http/request-parsing.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  API_CLIENT_OCCURRENCES_PATH,
  HTTP_ERROR,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import { TRIP_OCCURRENCE_CASE_DECISION_KINDS } from '../../database/trip.schema.js'
import type { TripOccurrenceCaseDecisionKind } from '../../database/trip.schema.js'
import type { OccurrenceAttachmentView } from '../../trips/application/occurrence-attachment.service.js'
import type {
  ContractorOccurrenceCaseTransition,
  ContractorOccurrenceListFilter,
  DecideOccurrenceCaseUseCase,
} from '../application/decide-occurrence-case.use-case.js'
import type {
  ContractorOccurrenceItem,
  ContractorOccurrenceListItem,
} from '../infrastructure/contractor-occurrence.query.js'
import { parseContractorPeriod } from './contractor-delivery.routes.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
const DECIDE_POLICY = { permission: 'occurrences.decide', scope: 'company' } as const

const OCCURRENCE_DECISION_PATH = `${API_CLIENT_OCCURRENCES_PATH}/:id/decision`

const MAX_NOTE_LENGTH = 2000
const MAX_TYPE_NAME_LENGTH = 120

/** `type` liga o recorte do resumo: o tipo e o período (`from`/`to`) que o bloco por tipo contou. */
function parseOccurrenceListFilter(query: URLSearchParams): ContractorOccurrenceListFilter {
  const typeName = query.get('type')?.trim() ?? ''
  if (typeName === '') return {}
  if (typeName.length > MAX_TYPE_NAME_LENGTH) throw new ApiError(HTTP_ERROR.invalidRequest)
  const { from, until } = parseContractorPeriod(query)

  return { period: { from, until }, typeName }
}

const OCCURRENCE_LIST_RATE_LIMIT = {
  maxRequests: 60,
  scope: 'contractor-occurrence-list',
  store: 'postgres',
  windowSeconds: 300,
} as const

/** Decidir é raro e escreve estado — balde mais apertado que a listagem. */
const OCCURRENCE_DECISION_RATE_LIMIT = {
  maxRequests: 20,
  scope: 'contractor-occurrence-decision',
  store: 'postgres',
  windowSeconds: 300,
} as const

const decisionSchema = z
  .object({
    kind: z.enum(TRIP_OCCURRENCE_CASE_DECISION_KINDS),
    note: z.string().trim().max(MAX_NOTE_LENGTH).optional(),
  })
  .strict()

export type ContractorOccurrenceRoutesDependencies = {
  /**
   * Spec 183 T651 (RF21): a referência opaca da conversa de cada ocorrência da página, numa leitura
   * só, com as não lidas da conta (T653). Ausente no mapa é `conversationRef: null` — a contratante
   * do recorte não é a da conversa.
   */
  readonly conversationRefs: (input: {
    readonly context: CompanyContext
    readonly occurrenceIds: readonly string[]
  }) => Promise<ReadonlyMap<string, { readonly ref: string; readonly unreadCount: number }>>
  readonly decideOccurrenceCase: DecideOccurrenceCaseUseCase
  /** Spec 164 T11: a foto — reuso do gateway de presigned de 5 min, sem `objectKey`/`bucket`. */
  readonly readAttachments: (input: {
    readonly context: CompanyContext
    readonly occurrenceId: string
  }) => Promise<readonly OccurrenceAttachmentView[]>
}

export function createContractorOccurrenceRoutes(
  dependencies: ContractorOccurrenceRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{ readonly filter: ContractorOccurrenceListFilter }>({
      async handle({ context, input }): Promise<Response> {
        const occurrences = await dependencies.decideOccurrenceCase.list({
          context: context.scope,
          filter: input.filter,
        })
        const refs = await dependencies.conversationRefs({
          context: context.scope,
          occurrenceIds: occurrences.map((occurrence) => occurrence.occurrenceId),
        })
        const data = await Promise.all(
          occurrences.map(async (occurrence) => ({
            ...(await serialize(dependencies, context.scope, occurrence)),
            /**
             * Spec 348 D21: a conta pode conversar e decidir esta ocorrência. A referência só nasce
             * no recorte dos clientes autorizados, então ter referência é estar autorizada.
             */
            conversationAllowed: refs.has(occurrence.occurrenceId),
            conversationRef: refs.get(occurrence.occurrenceId)?.ref ?? null,
            conversationUnreadCount: refs.get(occurrence.occurrenceId)?.unreadCount ?? 0,
          })),
        )

        return jsonResponse({ body: { data }, status: 200 })
      },
      method: 'GET',
      parse: ({ request }) => ({
        filter: parseOccurrenceListFilter(new URL(request.url).searchParams),
      }),
      pathname: API_CLIENT_OCCURRENCES_PATH,
      policy: TRACK_POLICY,
      rateLimit: OCCURRENCE_LIST_RATE_LIMIT,
    }),
    defineRoute<{
      readonly kind: TripOccurrenceCaseDecisionKind
      readonly note?: string
      readonly occurrenceId: string
    }>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.decideOccurrenceCase.decide({
          context: context.scope,
          kind: input.kind,
          occurrenceId: input.occurrenceId,
          ...(input.note === undefined ? {} : { note: input.note }),
        })

        return jsonResponse({ body: { data: serializeTransition(result) }, status: 200 })
      },
      method: 'POST',
      async parse({ pathParameters, request }) {
        const body = await parseBody(decisionSchema, request)
        return {
          kind: body.kind,
          occurrenceId: parseUuidPathIdentifier(pathParameters.id ?? ''),
          ...(body.note === undefined ? {} : { note: body.note }),
        }
      },
      pathname: OCCURRENCE_DECISION_PATH,
      policy: DECIDE_POLICY,
      rateLimit: OCCURRENCE_DECISION_RATE_LIMIT,
    }),
  ]
}

async function serialize(
  dependencies: ContractorOccurrenceRoutesDependencies,
  context: CompanyContext,
  occurrence: ContractorOccurrenceListItem,
): Promise<Record<string, unknown>> {
  const attachments = await dependencies.readAttachments({
    context,
    occurrenceId: occurrence.occurrenceId,
  })

  return {
    attachments: attachments.map(serializeAttachment),
    caseStatus: occurrence.caseStatus,
    decidedAt: occurrence.decidedAt,
    decisionKind: occurrence.decisionKind,
    deliveredToDriverAt: occurrence.deliveredToDriverAt,
    firstResponseAt: occurrence.firstResponseAt,
    items: occurrence.items.map(serializeItem),
    nfe: {
      accessKey: occurrence.nfeAccessKey,
      number: occurrence.nfeNumber,
      series: occurrence.nfeSeries,
    },
    note: occurrence.note,
    occurrenceId: occurrence.occurrenceId,
    occurrenceTypeName: occurrence.occurrenceTypeName,
    openedAt: occurrence.openedAt,
    resolvedAt: occurrence.resolvedAt,
    stage: occurrence.stage,
  }
}

function serializeItem(item: ContractorOccurrenceItem): Record<string, unknown> {
  return {
    code: item.code,
    description: item.description,
    quantity: item.quantity,
    unit: item.unit,
  }
}

function serializeAttachment(attachment: OccurrenceAttachmentView): Record<string, unknown> {
  return {
    downloadUrl: attachment.downloadUrl,
    expired: attachment.expired,
    id: attachment.id,
    position: attachment.position,
    thumbnailUrl: attachment.thumbnailUrl,
  }
}

function serializeTransition(result: ContractorOccurrenceCaseTransition): Record<string, unknown> {
  return { kind: result.kind, status: result.status }
}

function jsonResponse(input: { readonly body: object; readonly status: number }): Response {
  return new Response(JSON.stringify(input.body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status: input.status,
  })
}
