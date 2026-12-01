/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import type { TripStopNfeXml, TripStopNfeXmlWrite } from './tripStopNfeXml.types'
import { tripStopNfeXmlFromApi, tripStopNfeXmlListFromApi } from './tripStopNfeXml.validation'

export class TripStopNfeXmlRequestError extends Error {
  public constructor(code: string) {
    super(code)
    this.name = 'TripStopNfeXmlRequestError'
  }
}

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type TripStopNfeXmlClient = Readonly<{
  list: (tripId: string) => Promise<readonly TripStopNfeXml[]>
  save: (
    input: Readonly<{ stopId: string; tripId: string; values: TripStopNfeXmlWrite }>,
  ) => Promise<TripStopNfeXml>
}>

function readErrorCode(payload: unknown): string {
  if (typeof payload === 'object' && payload !== null) {
    const error = (payload as { error?: unknown }).error
    const code =
      typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : null
    if (typeof code === 'string') return code
  }
  return 'REQUEST_FAILED'
}

async function request(
  dependencies: ClientDependencies,
  input: Readonly<{ body?: object; method: 'GET' | 'PUT'; path: string }>,
): Promise<unknown> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${await dependencies.getAccessToken()}`,
  }
  if (input.body !== undefined) headers['content-type'] = 'application/json'
  let response: Response
  try {
    response = await dependencies.fetch(
      new Request(`${dependencies.apiUrl}${input.path}`, {
        ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
        cache: 'no-store',
        headers,
        method: input.method,
      }),
    )
  } catch {
    throw new TripStopNfeXmlRequestError('REQUEST_FAILED')
  }
  let payload: unknown = {}
  try {
    const raw = await response.text()
    if (raw.length > 0) payload = JSON.parse(raw) as unknown
  } catch {
    throw new TripStopNfeXmlRequestError('RESPONSE_INVALID')
  }
  if (!response.ok) throw new TripStopNfeXmlRequestError(readErrorCode(payload))
  return payload
}

function parsed<T>(read: () => T): T {
  try {
    return read()
  } catch {
    throw new TripStopNfeXmlRequestError('RESPONSE_INVALID')
  }
}

export function createTripStopNfeXmlClient(dependencies: ClientDependencies): TripStopNfeXmlClient {
  return {
    async list(tripId) {
      const payload = await request(dependencies, {
        method: 'GET',
        path: `/trips/${encodeURIComponent(tripId)}/nfe-xml-stops`,
      })
      return parsed(() => tripStopNfeXmlListFromApi(payload))
    },
    async save({ stopId, tripId, values }) {
      const payload = await request(dependencies, {
        body: values,
        method: 'PUT',
        path: `/trips/${encodeURIComponent(tripId)}/stops/${encodeURIComponent(stopId)}/nfe-xml`,
      })
      return parsed(() => tripStopNfeXmlFromApi(payload))
    },
  }
}

export function getTripStopNfeXmlClient(): TripStopNfeXmlClient {
  return createTripStopNfeXmlClient({
    apiUrl: getIdentityEnvironment().apiBaseUrl,
    fetch: (input, init) => fetch(input, init),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })
}
