/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  toNfseProviderSettings,
  type NfseProvider,
  type NfseProviderSettings,
} from './nfseProvider.service'

export const NFSE_PROVIDER_SETTINGS_PATH = '/company-settings/nfse-provider'

export const NFSE_PROVIDER_FAILURE = {
  CERTIFICATE_MISSING: 'certificateMissing',
  FAILED: 'failed',
  FORBIDDEN: 'forbidden',
  INVALID: 'invalid',
  PROFILE_MISSING: 'profileMissing',
  UNAUTHENTICATED: 'unauthenticated',
} as const

export type NfseProviderFailure = (typeof NFSE_PROVIDER_FAILURE)[keyof typeof NFSE_PROVIDER_FAILURE]

export class NfseProviderRequestError extends Error {
  public readonly failure: NfseProviderFailure

  public constructor(failure: NfseProviderFailure) {
    super(`NFSE_PROVIDER_${failure.toUpperCase()}`)
    this.failure = failure
  }
}

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type NfseProviderClient = Readonly<{
  get: () => Promise<NfseProviderSettings>
  save: (provider: NfseProvider) => Promise<NfseProviderSettings>
}>

function failureOfStatus(status: number): NfseProviderFailure {
  if (status === 400) return NFSE_PROVIDER_FAILURE.INVALID
  if (status === 401) return NFSE_PROVIDER_FAILURE.UNAUTHENTICATED
  if (status === 403) return NFSE_PROVIDER_FAILURE.FORBIDDEN
  if (status === 409) return NFSE_PROVIDER_FAILURE.PROFILE_MISSING
  if (status === 422) return NFSE_PROVIDER_FAILURE.CERTIFICATE_MISSING
  return NFSE_PROVIDER_FAILURE.FAILED
}

async function requestSettings(
  dependencies: ClientDependencies,
  init: Readonly<{ body?: Readonly<{ provider: NfseProvider }>; method: 'GET' | 'PUT' }>,
): Promise<NfseProviderSettings> {
  const accessToken = await dependencies.getAccessToken()
  let response: Response
  try {
    response = await dependencies.fetch(
      new Request(`${dependencies.apiUrl}${NFSE_PROVIDER_SETTINGS_PATH}`, {
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        cache: 'no-store',
        headers: {
          authorization: `Bearer ${accessToken}`,
          ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        method: init.method,
      }),
    )
  } catch {
    throw new NfseProviderRequestError(NFSE_PROVIDER_FAILURE.FAILED)
  }
  if (!response.ok) throw new NfseProviderRequestError(failureOfStatus(response.status))
  const body: unknown = await response.json().catch(() => undefined)
  const settings = toNfseProviderSettings(
    typeof body === 'object' && body !== null ? (body as { data?: unknown }).data : undefined,
  )
  if (settings === null) throw new NfseProviderRequestError(NFSE_PROVIDER_FAILURE.FAILED)
  return settings
}

/** Spec 345 T4.1: o provedor da NFS-e por empresa (`settings.manage`). O corpo do `PUT` é só `{ provider }`. */
export function createNfseProviderClient(dependencies: ClientDependencies): NfseProviderClient {
  return {
    get: () => requestSettings(dependencies, { method: 'GET' }),
    save: (provider) => requestSettings(dependencies, { body: { provider }, method: 'PUT' }),
  }
}
