/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T4c (D23). Duas pontas do mesmo pedido:
 *
 * - **portal** (`deliveries.track`): a contratante lê a janela e o último pedido da nota e pede a
 *   alteração. A rota nomeia a nota pela chave de acesso, como o agendamento — nenhum id interno.
 * - **escritório** (`trip.manage`, a permissão do desvio de endereço do painel): confirma (aplica o
 *   desvio da ADR-0043 §3) ou recusa.
 */
import { z } from 'zod'

import { defineRoute } from '../../http/router.service.js'
import {
  parseBody,
  parseOptionalBody,
  parseUuidPathIdentifier,
} from '../../http/request-parsing.service.js'
import { BRAZILIAN_STATE_IBGE_PREFIX } from '../../address-correction/domain/brazilian-state.constant.js'
import {
  API_CLIENT_DELIVERIES_PATH,
  API_CONTRACTOR_ADDRESS_CHANGE_CONFIRM_PATH,
  API_CONTRACTOR_ADDRESS_CHANGE_REFUSE_PATH,
  HTTP_ERROR,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import { CHAVE_PATTERN } from '../../shared/tax-id.service.js'
import type {
  AddressChangeRequestRecord,
  ContractorAddressChangeUseCase,
} from '../application/contractor-address-change.use-case.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
const TRIP_MANAGE_POLICY = { permission: 'trip.manage', scope: 'company' } as const

const DELIVERY_ADDRESS_CHANGE_PATH = `${API_CLIENT_DELIVERIES_PATH}/:accessKey/address-change`

const STATES = Object.keys(BRAZILIAN_STATE_IBGE_PREFIX) as [string, ...string[]]

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === undefined || value === '' ? null : value))

const requestSchema = z
  .object({
    city: z.string().trim().min(1).max(120),
    complement: optionalText(120),
    district: optionalText(120),
    number: z.string().trim().min(1).max(20),
    postalCode: z
      .string()
      .transform((value) => value.replace(/\D/gu, ''))
      .pipe(z.string().regex(/^[0-9]{8}$/u)),
    reason: optionalText(500),
    state: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .pipe(z.enum(STATES)),
    street: z.string().trim().min(1).max(200),
  })
  .strict()

const refuseSchema = z.object({ note: optionalText(500) }).strict()

type RequestBody = z.infer<typeof requestSchema>

export function createContractorAddressChangeRoutes(dependencies: {
  readonly useCase: Pick<ContractorAddressChangeUseCase, 'read' | 'request'>
}): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{ readonly accessKey: string }>({
      async handle({ context, input }): Promise<Response> {
        const state = await dependencies.useCase.read({
          accessKey: input.accessKey,
          context: context.scope,
        })
        return json(
          {
            data: {
              eligibility: state.eligibility,
              request: state.request === null ? null : serializeRequest(state.request),
            },
          },
          200,
        )
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        accessKey: parseAccessKey(pathParameters.accessKey ?? ''),
      }),
      pathParameterFormat: 'opaque',
      pathname: DELIVERY_ADDRESS_CHANGE_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{ readonly accessKey: string; readonly body: RequestBody }>({
      async handle({ context, input }): Promise<Response> {
        const { reason, ...address } = input.body
        const request = await dependencies.useCase.request({
          accessKey: input.accessKey,
          address,
          context: context.scope,
          reason,
        })
        return json({ data: serializeRequest(request) }, 201)
      },
      method: 'POST',
      async parse({ pathParameters, request }) {
        return {
          accessKey: parseAccessKey(pathParameters.accessKey ?? ''),
          body: await parseBody(requestSchema, request),
        }
      },
      pathParameterFormat: 'opaque',
      pathname: DELIVERY_ADDRESS_CHANGE_PATH,
      policy: TRACK_POLICY,
    }),
  ]
}

export function createContractorAddressChangeOfficeRoutes(dependencies: {
  readonly useCase: Pick<ContractorAddressChangeUseCase, 'confirm' | 'refuse'>
}): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{ readonly requestId: string }>({
      async handle({ context, input }): Promise<Response> {
        const decided = await dependencies.useCase.confirm({
          context: context.scope,
          requestId: input.requestId,
        })
        return json({ data: decided }, 200)
      },
      method: 'POST',
      parse: ({ pathParameters }) => ({
        requestId: parseUuidPathIdentifier(pathParameters.requestId ?? ''),
      }),
      pathname: API_CONTRACTOR_ADDRESS_CHANGE_CONFIRM_PATH,
      policy: TRIP_MANAGE_POLICY,
    }),
    defineRoute<{ readonly note: string | null; readonly requestId: string }>({
      async handle({ context, input }): Promise<Response> {
        const decided = await dependencies.useCase.refuse({
          context: context.scope,
          note: input.note,
          requestId: input.requestId,
        })
        return json({ data: decided }, 200)
      },
      method: 'POST',
      async parse({ pathParameters, request }) {
        const body = await parseOptionalBody(refuseSchema, request)
        return {
          note: body.note ?? null,
          requestId: parseUuidPathIdentifier(pathParameters.requestId ?? ''),
        }
      },
      pathname: API_CONTRACTOR_ADDRESS_CHANGE_REFUSE_PATH,
      policy: TRIP_MANAGE_POLICY,
    }),
  ]
}

/**
 * O que a contratante lê do próprio pedido: o endereço que ela digitou, a situação e a observação da
 * recusa. Fica de fora o id interno, quem decidiu e o código IBGE (que é nosso, não dela).
 */
function serializeRequest(request: AddressChangeRequestRecord): Record<string, unknown> {
  return {
    city: request.city,
    complement: request.complement,
    createdAt: request.createdAt.toISOString(),
    decidedAt: request.decidedAt?.toISOString() ?? null,
    decisionNote: request.decisionNote,
    district: request.district,
    number: request.number,
    postalCode: request.postalCode,
    reason: request.reason,
    state: request.state,
    status: request.status,
    street: request.street,
  }
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status,
  })
}

function parseAccessKey(value: string): string {
  const accessKey = value.trim().toUpperCase()
  if (!CHAVE_PATTERN.test(accessKey)) throw new ApiError(HTTP_ERROR.invalidRequest)
  return accessKey
}
