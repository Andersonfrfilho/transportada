/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1 (RF3, contrato): as duas portas HTTP do envio do XML da NF-e ao cliente. As duas chamam o mesmo
 * `SendNfeXmlToClient` (D3), com o mesmo corpo estrito (`nfe-xml-delivery.schema.ts`) e a mesma resposta.
 *
 * - **Motorista:** `POST /me/trips/current/documents/:documentId/nfe-xml-delivery`, `trip.report` (a mesma do envio do
 *   boleto, 279). Sem id de viagem no caminho (desenho da spec 079): a viagem é a atual do vínculo da conta, e nota de
 *   outra viagem responde 404 como se não existisse (CA07).
 * - **Painel:** `POST /trips/:id/documents/:documentId/nfe-xml-delivery`, `occurrences.resolve` (decisão do Anderson em
 *   01/12: a permissão que já manda mensagem ao cliente; nenhuma permissão nova). Vale em qualquer status (D4, CA09).
 *
 * `:documentId` é `trip_documents.id`. Resposta `{ data: { documentId, requestId, results[] } }`, `201` quando algum
 * destinatário entrou na fila agora e `200` quando todos já tinham recebido ou a mesma chave de idempotência repetiu o pedido (CA06); sempre `no-store`.
 *
 * T2 (RF3/RF7): a leitura do estado no mesmo caminho, `GET` — motorista com `trip.read` (a viagem atual, como o envio),
 * painel com `fleet.read`. Resposta `{ data: NfeXmlDeliveryState }`, `no-store`; endereço só mascarado.
 */
import { parseUuidPathIdentifier } from '../../http/request-parsing.service.js'
import { defineRoute } from '../../http/router.service.js'
import {
  API_ME_CURRENT_TRIP_PATH,
  API_TRIPS_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import { DriverNotRegisteredError } from '../../trips/domain/trip.error.js'
import type {
  NfeXmlDeliveryState,
  ReadNfeXmlDeliveryState,
  SendNfeXmlToClient,
  SendNfeXmlToClientResult,
} from '../application/nfe-xml-delivery.port.js'
import {
  parseNfeXmlDeliveryRequest,
  type NfeXmlDeliveryRequestBody,
} from './nfe-xml-delivery.schema.js'

export const DRIVER_NFE_XML_DELIVERY_PATH = `${API_ME_CURRENT_TRIP_PATH}/documents/:documentId/nfe-xml-delivery`
export const OFFICE_NFE_XML_DELIVERY_PATH = `${API_TRIPS_PATH}/:id/documents/:documentId/nfe-xml-delivery`

const DRIVER_POLICY = { permission: 'trip.report', scope: 'company' } as const
const OFFICE_POLICY = { permission: 'occurrences.resolve', scope: 'company' } as const
const DRIVER_READ_POLICY = { permission: 'trip.read', scope: 'company' } as const
const OFFICE_READ_POLICY = { permission: 'fleet.read', scope: 'company' } as const

/**
 * Cada pedido pode pôr até 5 e-mails na fila: balde próprio no Postgres, um para as duas portas (o mesmo pedido pode
 * chegar do app e do painel). O teto de verdade por nota é o diário da política (D7); este segura o abuso por conta.
 */
export const NFE_XML_DELIVERY_RATE_LIMIT = {
  maxRequests: 30,
  scope: 'nfe-xml-delivery',
  store: 'postgres',
  windowSeconds: 300,
} as const

type DriverInput = NfeXmlDeliveryRequestBody &
  Readonly<{ correlationId: string; documentId: string }>
type OfficeInput = DriverInput & Readonly<{ tripId: string }>

function stateResponse(state: NfeXmlDeliveryState): Response {
  return new Response(JSON.stringify({ data: state }), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status: 200,
  })
}

function jsonResponse(result: SendNfeXmlToClientResult): Response {
  const { replayed, ...data } = result
  const queued =
    replayed !== true && data.results.some((recipient) => recipient.outcome === 'queued')
  return new Response(JSON.stringify({ data }), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status: queued ? 201 : 200,
  })
}

export function createNfeXmlDeliveryRoutes(dependencies: {
  readonly resolveDriverId: (context: {
    readonly companyId: string
    readonly membershipId: string
  }) => Promise<null | string>
  readonly readNfeXmlDeliveryState: ReadNfeXmlDeliveryState
  readonly sendNfeXmlToClient: SendNfeXmlToClient
}): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<Readonly<{ documentId: string }>>({
      async handle({ context, input }): Promise<Response> {
        const driverId = await dependencies.resolveDriverId(context.scope)
        if (driverId === null) throw new DriverNotRegisteredError()
        return stateResponse(
          await dependencies.readNfeXmlDeliveryState({
            companyId: context.scope.companyId,
            driverId,
            target: { documentId: input.documentId, scope: 'driver_current_trip' },
          }),
        )
      },
      method: 'GET',
      parse: ({ pathParameters }) =>
        Promise.resolve({ documentId: parseUuidPathIdentifier(pathParameters.documentId ?? '') }),
      pathname: DRIVER_NFE_XML_DELIVERY_PATH,
      policy: DRIVER_READ_POLICY,
    }),
    defineRoute<Readonly<{ documentId: string; tripId: string }>>({
      async handle({ context, input }): Promise<Response> {
        return stateResponse(
          await dependencies.readNfeXmlDeliveryState({
            companyId: context.scope.companyId,
            driverId: null,
            target: { documentId: input.documentId, scope: 'trip', tripId: input.tripId },
          }),
        )
      },
      method: 'GET',
      parse: ({ pathParameters }) =>
        Promise.resolve({
          documentId: parseUuidPathIdentifier(pathParameters.documentId ?? ''),
          tripId: parseUuidPathIdentifier(pathParameters.id ?? ''),
        }),
      pathname: OFFICE_NFE_XML_DELIVERY_PATH,
      policy: OFFICE_READ_POLICY,
    }),
    defineRoute<DriverInput>({
      async handle({ context, input }): Promise<Response> {
        const driverId = await dependencies.resolveDriverId(context.scope)
        if (driverId === null) throw new DriverNotRegisteredError()
        const result = await dependencies.sendNfeXmlToClient({
          companyId: context.scope.companyId,
          correlationId: input.correlationId,
          idempotencyKey: input.idempotencyKey,
          recipients: input.recipients,
          requester: { channel: 'app', driverId, kind: 'driver', userId: context.scope.userId },
          resend: input.resend,
          target: { documentId: input.documentId, scope: 'driver_current_trip' },
        })
        return jsonResponse(result)
      },
      method: 'POST',
      async parse({ correlationId, pathParameters, request }) {
        const documentId = parseUuidPathIdentifier(pathParameters.documentId ?? '')
        return { ...(await parseNfeXmlDeliveryRequest(request)), correlationId, documentId }
      },
      pathname: DRIVER_NFE_XML_DELIVERY_PATH,
      policy: DRIVER_POLICY,
      rateLimit: NFE_XML_DELIVERY_RATE_LIMIT,
    }),
    defineRoute<OfficeInput>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.sendNfeXmlToClient({
          companyId: context.scope.companyId,
          correlationId: input.correlationId,
          idempotencyKey: input.idempotencyKey,
          recipients: input.recipients,
          requester: { kind: 'office', userId: context.scope.userId },
          resend: input.resend,
          target: { documentId: input.documentId, scope: 'trip', tripId: input.tripId },
        })
        return jsonResponse(result)
      },
      method: 'POST',
      async parse({ correlationId, pathParameters, request }) {
        const tripId = parseUuidPathIdentifier(pathParameters.id ?? '')
        const documentId = parseUuidPathIdentifier(pathParameters.documentId ?? '')
        return { ...(await parseNfeXmlDeliveryRequest(request)), correlationId, documentId, tripId }
      },
      pathname: OFFICE_NFE_XML_DELIVERY_PATH,
      policy: OFFICE_POLICY,
      rateLimit: NFE_XML_DELIVERY_RATE_LIMIT,
    }),
  ]
}
