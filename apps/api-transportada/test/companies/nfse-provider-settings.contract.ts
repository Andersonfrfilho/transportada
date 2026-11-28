/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import type {
  NfseProviderSettings,
  NfseProviderSettingsPort,
} from '../../src/companies/application/nfse-provider-settings.port.js'
import {
  createGetNfseProviderSettingsUseCase,
  createSaveNfseProviderSettingsUseCase,
} from '../../src/companies/application/nfse-provider-settings.use-case.js'
import { createNfseProviderSettingsRoutes } from '../../src/companies/presentation/nfse-provider-settings.routes.js'
import { parseNfseProviderSettingsBody } from '../../src/companies/presentation/nfse-provider-settings.schema.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import { API_COMPANY_SETTINGS_NFSE_PROVIDER_PATH } from '../../src/shared/api.constant.js'
import { ApiError } from '../../src/shared/api.error.js'

/**
 * Spec 345 T2.4: o provedor da NFS-e por empresa. O corpo é estrito, a empresa vem só do contexto, e
 * trocar para o nacional sem certificado válido é recusado antes de gravar. A auditoria só na mudança
 * e a trava por empresa são do repositório e ficam na integração com Postgres.
 */
const COMPANY_ID = '11111111-1111-4111-8111-111111111111'
const USER_ID = '33333333-3333-4333-8333-333333333333'
const RESOLVED_IP = '10.0.0.9'
const FORGED_IP = '6.6.6.6'
const UPDATED_AT = new Date('2026-11-28T12:00:00.000Z')
const EXPIRES_AT = new Date('2027-06-01T00:00:00.000Z')

const MANAGER_CONTEXT: CompanyContext = {
  companyId: COMPANY_ID,
  kind: 'company',
  membershipId: '44444444-4444-4444-8444-444444444444',
  permissions: new Set(['settings.manage']),
  roles: ['company-admin'],
  userId: USER_ID,
}

function settings(overrides: Partial<NfseProviderSettings> = {}): NfseProviderSettings {
  return {
    certificate: { expiresAt: EXPIRES_AT, ready: true },
    fiscalEnvironment: 'production',
    profiles: { active: 2, withoutNationalTaxation: 0 },
    provider: 'nacional',
    updatedAt: UPDATED_AT,
    ...overrides,
  }
}

function fakePort(initial: NfseProviderSettings) {
  let stored = initial
  const saves: Record<string, unknown>[] = []
  const port: NfseProviderSettingsPort = {
    find: async () => stored,
    save: async (params) => {
      saves.push(params)
      stored = { ...stored, provider: params.provider }
      return stored
    },
  }
  return { port, saves }
}

function routesFor(port: NfseProviderSettingsPort) {
  const dependencies = { settings: port }
  return createNfseProviderSettingsRoutes({
    get: createGetNfseProviderSettingsUseCase(dependencies),
    resolveClientIp: () => RESOLVED_IP,
    save: createSaveNfseProviderSettingsUseCase(dependencies),
  })
}

function callRoute(params: {
  readonly body?: unknown
  readonly method: 'GET' | 'PUT'
  readonly port: NfseProviderSettingsPort
}): Promise<Response> {
  const route = routesFor(params.port).find((candidate) => candidate.method === params.method)
  if (route === undefined) throw new Error(`missing ${params.method}`)
  return route.execute({
    context: { identity: undefined, scope: MANAGER_CONTEXT } as never,
    correlationId: 'nfse-provider-contract',
    pathParameters: {},
    request: new Request(`http://api.test${API_COMPANY_SETTINGS_NFSE_PROVIDER_PATH}`, {
      ...(params.body === undefined
        ? {}
        : {
            body: JSON.stringify(params.body),
            headers: { 'content-type': 'application/json', 'x-forwarded-for': FORGED_IP },
          }),
      method: params.method,
    }),
  })
}

function bodyRequest(value: unknown): Request {
  return new Request(`http://api.test${API_COMPANY_SETTINGS_NFSE_PROVIDER_PATH}`, {
    body: JSON.stringify(value),
    headers: { 'content-type': 'application/json' },
    method: 'PUT',
  })
}

async function rejection(attempt: () => Promise<unknown>): Promise<ApiError> {
  try {
    await attempt()
  } catch (error) {
    if (error instanceof ApiError) return error
    throw error
  }
  throw new Error('expected a rejection')
}

describe('nfse provider settings: body (spec 345 T2.4)', () => {
  test('accepts the two providers', async () => {
    for (const provider of ['nacional', 'nota_rp'] as const) {
      expect(await parseNfseProviderSettingsBody(bodyRequest({ provider }))).toEqual({ provider })
    }
  })

  test('refuses an unknown provider, null, a missing key and any extra key with 400', async () => {
    for (const value of [
      { provider: 'notarp' },
      { provider: null },
      {},
      { companyId: COMPANY_ID, provider: 'nacional' },
      { environment: 'production', provider: 'nacional' },
    ]) {
      const error = await rejection(() => parseNfseProviderSettingsBody(bodyRequest(value)))
      expect(error.status).toBe(400)
    }
  })
})

describe('nfse provider settings: routes (spec 345 T2.4)', () => {
  test('GET answers the provider, the readiness and no-store, from a field allow-list', async () => {
    const { port } = fakePort(settings())
    const response = await callRoute({ method: 'GET', port })

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({
      data: {
        certificate: { expiresAt: EXPIRES_AT.toISOString(), ready: true },
        fiscalEnvironment: 'production',
        profiles: { active: 2, withoutNationalTaxation: 0 },
        provider: 'nacional',
        updatedAt: UPDATED_AT.toISOString(),
      },
    })
  })

  test('GET before any change has no update date and no certificate date', async () => {
    const { port } = fakePort(
      settings({ certificate: { expiresAt: null, ready: false }, updatedAt: null }),
    )
    const data = (
      (await (await callRoute({ method: 'GET', port })).json()) as {
        data: { certificate: unknown; updatedAt: unknown }
      }
    ).data

    expect(data.updatedAt).toBeNull()
    expect(data.certificate).toEqual({ expiresAt: null, ready: false })
  })

  test('PUT hands the port the context company and actor, the resolved IP and the correlation id', async () => {
    const { port, saves } = fakePort(settings())
    await callRoute({ body: { provider: 'nota_rp' }, method: 'PUT', port })

    expect(saves).toEqual([
      {
        companyId: COMPANY_ID,
        correlationId: 'nfse-provider-contract',
        ipAddress: RESOLVED_IP,
        provider: 'nota_rp',
        userId: USER_ID,
      },
    ])
    expect(JSON.stringify(saves)).not.toContain(FORGED_IP)
  })

  test('both verbs require settings.manage in the company scope', () => {
    const policies = routesFor(fakePort(settings()).port).map(
      (route) => (route as unknown as { policy: unknown }).policy,
    )
    expect(policies).toEqual([
      { permission: 'settings.manage', scope: 'company' },
      { permission: 'settings.manage', scope: 'company' },
    ])
  })
})
