import { describe, expect, test } from 'bun:test'

import {
  createNfseProviderClient,
  NFSE_PROVIDER_FAILURE,
  NfseProviderRequestError,
} from '../../src/modules/nfse-invoice/shared/nfseProviderClient.service'
import {
  resolveNfseProviderBlockers,
  toNfseProviderSettings,
  type NfseProviderSettings,
} from '../../src/modules/nfse-invoice/shared/nfseProvider.service'

const API_URL = 'https://api.example.test'
const PATH = `${API_URL}/company-settings/nfse-provider`

const SETTINGS_BODY = {
  certificate: { expiresAt: '2027-06-01T00:00:00.000Z', ready: true },
  fiscalEnvironment: 'production',
  profiles: { active: 2, withoutNationalTaxation: 1 },
  provider: 'nacional',
  updatedAt: null,
}

const READY: NfseProviderSettings = {
  certificate: { expiresAt: '2027-06-01T00:00:00.000Z', ready: true },
  fiscalEnvironment: 'production',
  profiles: { active: 2, withoutNationalTaxation: 0 },
  provider: 'nacional',
  updatedAt: null,
}

function recordingClient(respond: (request: Request) => Response) {
  const requests: Request[] = []
  const client = createNfseProviderClient({
    apiUrl: API_URL,
    fetch: (input) => {
      const request = input as Request
      requests.push(request)
      return Promise.resolve(respond(request))
    },
    getAccessToken: () => Promise.resolve('synthetic-token'),
  })
  return { client, requests }
}

function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify({ data }), { status })
}

async function failureOf(attempt: () => Promise<unknown>): Promise<string> {
  try {
    await attempt()
  } catch (error) {
    if (error instanceof NfseProviderRequestError) return error.failure
    throw error
  }
  throw new Error('expected a rejection')
}

describe('nfse provider settings (spec 345 T4.1)', () => {
  test('reads the settings over an authenticated no-store GET', async () => {
    const { client, requests } = recordingClient(() => json(200, SETTINGS_BODY))

    expect(await client.get()).toEqual(SETTINGS_BODY as NfseProviderSettings)
    expect(requests[0]?.url).toBe(PATH)
    expect(requests[0]?.method).toBe('GET')
    expect(requests[0]?.headers.get('authorization')).toBe('Bearer synthetic-token')
    expect(requests[0]?.cache).toBe('no-store')
  })

  test('saves with a body of exactly { provider }', async () => {
    const { client, requests } = recordingClient(() => json(200, SETTINGS_BODY))

    await client.save('nota_rp')

    expect(requests[0]?.method).toBe('PUT')
    expect(await requests[0]?.json()).toEqual({ provider: 'nota_rp' })
  })

  test('maps the API refusals to a stable failure', async () => {
    const cases: readonly [number, string][] = [
      [403, NFSE_PROVIDER_FAILURE.FORBIDDEN],
      [409, NFSE_PROVIDER_FAILURE.PROFILE_MISSING],
      [422, NFSE_PROVIDER_FAILURE.CERTIFICATE_MISSING],
      [500, NFSE_PROVIDER_FAILURE.FAILED],
    ]
    for (const [status, failure] of cases) {
      const { client } = recordingClient(() => json(status, {}))
      expect(await failureOf(() => client.save('nacional'))).toBe(failure)
    }
  })

  test('refuses a malformed or widened answer', () => {
    expect(toNfseProviderSettings({ ...SETTINGS_BODY, provider: 'notarp' })).toBeNull()
    expect(toNfseProviderSettings({ ...SETTINGS_BODY, extra: 1 })).toBeNull()
    expect(toNfseProviderSettings({ ...SETTINGS_BODY, profiles: { active: '2' } })).toBeNull()
    expect(toNfseProviderSettings(null)).toBeNull()
    expect(toNfseProviderSettings(SETTINGS_BODY)).not.toBeNull()
  })

  test('lists what blocks the national provider, in a fixed order', () => {
    expect(resolveNfseProviderBlockers(READY)).toEqual([])
    expect(
      resolveNfseProviderBlockers({
        ...READY,
        certificate: { expiresAt: null, ready: false },
        profiles: { active: 2, withoutNationalTaxation: 1 },
      }),
    ).toEqual(['certificateMissing', 'profilesWithoutNationalCode'])
    expect(
      resolveNfseProviderBlockers({
        ...READY,
        profiles: { active: 0, withoutNationalTaxation: 0 },
      }),
    ).toEqual(['noActiveProfile'])
  })
})
