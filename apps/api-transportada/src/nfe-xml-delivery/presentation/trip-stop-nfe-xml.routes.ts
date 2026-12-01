/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T4 (RF2): o painel lê e grava o "precisa do XML" por parada.
 * - `GET /trips/:id/nfe-xml-stops` (`trip.read`): todas as paradas da viagem, com o cadastro e o override.
 * - `PUT /trips/:id/stops/:stopId/nfe-xml` (`trip.manage`): só antes de a viagem sair.
 */
import { parseUuidPathIdentifier } from '../../http/request-parsing.service.js'
import { defineRoute } from '../../http/router.service.js'
import { API_TRIPS_PATH, JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import type {
  TripStopNfeXml,
  TripStopNfeXmlUseCase,
  TripStopNfeXmlWrite,
} from '../application/trip-stop-nfe-xml.port.js'
import { parseTripStopNfeXmlRequest } from './trip-stop-nfe-xml.schema.js'

export const TRIP_NFE_XML_STOPS_PATH = `${API_TRIPS_PATH}/:id/nfe-xml-stops`
export const TRIP_STOP_NFE_XML_PATH = `${API_TRIPS_PATH}/:id/stops/:stopId/nfe-xml`

const READ_POLICY = { permission: 'trip.read', scope: 'company' } as const
const MANAGE_POLICY = { permission: 'trip.manage', scope: 'company' } as const

function jsonResponse(body: object): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status: 200,
  })
}

export function createTripStopNfeXmlRoutes(dependencies: {
  readonly stops: TripStopNfeXmlUseCase
}): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{ readonly tripId: string }>({
      async handle({ context, input }): Promise<Response> {
        const data: readonly TripStopNfeXml[] = await dependencies.stops.list({
          companyId: context.scope.companyId,
          tripId: input.tripId,
        })
        return jsonResponse({ data })
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({ tripId: parseUuidPathIdentifier(pathParameters.id ?? '') }),
      pathname: TRIP_NFE_XML_STOPS_PATH,
      policy: READ_POLICY,
    }),
    defineRoute<{
      readonly correlationId: string
      readonly stopId: string
      readonly tripId: string
      readonly values: TripStopNfeXmlWrite
    }>({
      async handle({ context, input }): Promise<Response> {
        const data = await dependencies.stops.save({
          actor: {
            companyId: context.scope.companyId,
            correlationId: input.correlationId,
            userId: context.scope.userId,
          },
          stopId: input.stopId,
          tripId: input.tripId,
          values: input.values,
        })
        return jsonResponse({ data })
      },
      method: 'PUT',
      async parse({ correlationId, pathParameters, request }) {
        return {
          correlationId,
          stopId: parseUuidPathIdentifier(pathParameters.stopId ?? ''),
          tripId: parseUuidPathIdentifier(pathParameters.id ?? ''),
          values: await parseTripStopNfeXmlRequest(request),
        }
      },
      pathname: TRIP_STOP_NFE_XML_PATH,
      policy: MANAGE_POLICY,
    }),
  ]
}
