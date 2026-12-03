/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T3.1 (B4): a configuração "Portal do contratante" — corpo estrito com prazo de 1 a 365, padrão sem
 * linha (tudo desligado, 30 dias), empresa e ator só do contexto, permissão `settings.manage`, e a rota do portal
 * (`portal-features`) com a lista branca dos quatro valores. A auditoria antes/depois vive na integração.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import type {
  ContractorPortalSettingsPort,
  ContractorPortalStoredSettings,
} from '../../src/companies/application/contractor-portal-settings.port.js'
import {
  createGetContractorPortalSettingsUseCase,
  createSaveContractorPortalSettingsUseCase,
} from '../../src/companies/application/contractor-portal-settings.use-case.js'
import { createContractorPortalSettingsRoutes } from '../../src/companies/presentation/contractor-portal-settings.routes.js'
import { parseContractorPortalSettingsBody } from '../../src/companies/presentation/contractor-portal-settings.schema.js'
import { createReadContractorPortalFeaturesUseCase } from '../../src/contractor-portal/application/read-contractor-portal-features.use-case.js'
import { createContractorPortalFeaturesRoutes } from '../../src/contractor-portal/presentation/contractor-portal-features.routes.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import {
  COMPANY_ROLE_PERMISSIONS,
  resolveCompanyPermissions,
} from '../../src/identity/domain/authorization.policy.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import { API_COMPANY_SETTINGS_CONTRACTOR_PORTAL_PATH } from '../../src/shared/api.constant.js'
import { ApiError } from '../../src/shared/api.error.js'
import { CONTRACTOR_PORTAL_SETTINGS_DEFAULT } from '../../src/shared/contractor-portal-settings.constant.js'

const COMPANY_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_COMPANY_ID = '22222222-2222-4222-8222-222222222222'
const USER_ID = '33333333-3333-4333-8333-333333333333'
const UPDATED_AT = new Date('2026-12-03T10:00:00.000Z')
const RESOLVED_IP = '10.0.0.9'
const FORGED_IP = '6.6.6.6'

const MANAGER_CONTEXT: CompanyContext = {
  companyId: COMPANY_ID,
  kind: 'company',
  membershipId: '44444444-4444-4444-8444-444444444444',
  permissions: new Set(['settings.manage', 'deliveries.track']),
  roles: ['company-admin'],
  userId: USER_ID,
}

const NO_ROW: ContractorPortalStoredSettings = {
  ...CONTRACTOR_PORTAL_SETTINGS_DEFAULT,
  updatedAt: null,
}
const VALID_BODY = {
  assistantEnabled: true,
  coverageCitiesEnabled: false,
  inactiveRecipientDays: 45,
  recommendationsEnabled: true,
}

function fakePort(initial: ContractorPortalStoredSettings) {
  let stored = initial
  const saves: Record<string, unknown>[] = []
  const finds: Record<string, unknown>[] = []
  const port: ContractorPortalSettingsPort = {
    find: async (params) => {
      finds.push(params)
      return stored
    },
    save: async (params) => {
      saves.push(params)
      stored = {
        assistantEnabled: params.assistantEnabled,
        coverageCitiesEnabled: params.coverageCitiesEnabled,
        inactiveRecipientDays: params.inactiveRecipientDays,
        recommendationsEnabled: params.recommendationsEnabled,
        updatedAt: UPDATED_AT,
      }
      return stored
    },
  }
  return { finds, port, saves }
}

function settingsRoutes(port: ContractorPortalSettingsPort) {
  return createContractorPortalSettingsRoutes({
    get: createGetContractorPortalSettingsUseCase({ settings: port }),
    resolveClientIp: () => RESOLVED_IP,
    save: createSaveContractorPortalSettingsUseCase({ settings: port }),
  })
}

function callSettings(params: {
  readonly body?: unknown
  readonly method: 'GET' | 'PUT'
  readonly port: ContractorPortalSettingsPort
}): Promise<Response> {
  const route = settingsRoutes(params.port).find((candidate) => candidate.method === params.method)
  if (route === undefined) throw new Error(`missing ${params.method}`)

  return route.execute({
    context: { identity: undefined, scope: MANAGER_CONTEXT } as never,
    correlationId: 'contractor-portal-settings-contract',
    pathParameters: {},
    request: new Request(`http://api.test${API_COMPANY_SETTINGS_CONTRACTOR_PORTAL_PATH}`, {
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

async function readData(response: Response): Promise<Record<string, unknown>> {
  return ((await response.json()) as { readonly data: Record<string, unknown> }).data
}

function bodyRequest(value: unknown): Request {
  return new Request(`http://api.test${API_COMPANY_SETTINGS_CONTRACTOR_PORTAL_PATH}`, {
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

describe('contractor portal settings: body (spec 354 B4)', () => {
  test('accepts the four values and the limits of the inactivity window', async () => {
    expect(await parseContractorPortalSettingsBody(bodyRequest(VALID_BODY))).toEqual(VALID_BODY)
    for (const inactiveRecipientDays of [1, 365]) {
      const parsed = await parseContractorPortalSettingsBody(
        bodyRequest({ ...VALID_BODY, inactiveRecipientDays }),
      )
      expect(parsed.inactiveRecipientDays).toBe(inactiveRecipientDays)
    }
  })

  test('refuses an inactivity window outside 1..365, fractional or textual, with 400', async () => {
    for (const inactiveRecipientDays of [0, 366, -1, 30.5, '30', null]) {
      const error = await rejection(() =>
        parseContractorPortalSettingsBody(bodyRequest({ ...VALID_BODY, inactiveRecipientDays })),
      )
      expect(error.status).toBe(400)
    }
  })

  test('refuses a non-boolean switch and a missing field', async () => {
    for (const patch of [
      { assistantEnabled: 'true' },
      { recommendationsEnabled: 1 },
      { coverageCitiesEnabled: null },
    ]) {
      const error = await rejection(() =>
        parseContractorPortalSettingsBody(bodyRequest({ ...VALID_BODY, ...patch })),
      )
      expect(error.status).toBe(400)
    }
    const missing = {
      assistantEnabled: true,
      coverageCitiesEnabled: false,
      recommendationsEnabled: true,
    }
    expect(
      (await rejection(() => parseContractorPortalSettingsBody(bodyRequest(missing)))).status,
    ).toBe(400)
  })

  test('refuses any extra key: the company and the actor never come from the body', async () => {
    for (const extra of [
      { companyId: OTHER_COMPANY_ID },
      { updatedByUserId: USER_ID },
      { updatedAt: UPDATED_AT.toISOString() },
    ]) {
      const error = await rejection(() =>
        parseContractorPortalSettingsBody(bodyRequest({ ...VALID_BODY, ...extra })),
      )
      expect(error.status).toBe(400)
    }
  })
})

describe('contractor portal settings: routes (spec 354 B4)', () => {
  test('GET without a row answers the default: everything off, 30 days, no update date', async () => {
    const { port } = fakePort(NO_ROW)
    const response = await callSettings({ method: 'GET', port })

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await readData(response)).toEqual({
      assistantEnabled: false,
      coverageCitiesEnabled: false,
      inactiveRecipientDays: 30,
      recommendationsEnabled: false,
      updatedAt: null,
    })
  })

  test('PUT hands the port the context company and actor, the resolved IP and the correlation id', async () => {
    const { port, saves } = fakePort(NO_ROW)
    await callSettings({ body: VALID_BODY, method: 'PUT', port })

    expect(saves).toEqual([
      {
        ...VALID_BODY,
        companyId: COMPANY_ID,
        correlationId: 'contractor-portal-settings-contract',
        ipAddress: RESOLVED_IP,
        userId: USER_ID,
      },
    ])
    expect(JSON.stringify(saves)).not.toContain(FORGED_IP)
  })

  test('PUT with a companyId in the body is a 400 and never reaches the port', async () => {
    const { port, saves } = fakePort(NO_ROW)
    const failure = await rejection(() =>
      callSettings({ body: { ...VALID_BODY, companyId: OTHER_COMPANY_ID }, method: 'PUT', port }),
    )

    expect(failure.status).toBe(400)
    expect(saves).toEqual([])
  })

  test('the PUT answer is the same body a GET gives afterwards, and a leaky object does not spread', async () => {
    const { port } = fakePort({
      ...NO_ROW,
      companyId: OTHER_COMPANY_ID,
      updatedByUserId: USER_ID,
    } as unknown as ContractorPortalStoredSettings)
    const written = await readData(await callSettings({ body: VALID_BODY, method: 'PUT', port }))
    const read = await readData(await callSettings({ method: 'GET', port }))

    expect(written).toEqual({ ...VALID_BODY, updatedAt: UPDATED_AT.toISOString() })
    expect(read).toEqual(written)
    expect(JSON.stringify(read)).not.toContain(OTHER_COMPANY_ID)
  })

  test('both routes live under settings.manage, company scope, at the agreed path', () => {
    const routes = settingsRoutes(fakePort(NO_ROW).port)

    expect(routes.map((route) => `${route.method} ${route.pathname}`)).toEqual([
      'GET /company-settings/contractor-portal',
      'PUT /company-settings/contractor-portal',
    ])
    for (const route of routes) {
      expect(route.policy).toEqual({ permission: 'settings.manage', scope: 'company' })
    }
  })

  test('the routes read the company from the context and the IP from the injected resolver', () => {
    const source = readFileSync(
      new URL(
        '../../src/companies/presentation/contractor-portal-settings.routes.ts',
        import.meta.url,
      ),
      'utf8',
    )

    expect(source.match(/companyId: context\.scope\.companyId/g)?.length).toBe(2)
    expect(source).not.toContain('input.companyId')
    expect(source).toContain('resolveClientIp(request)')
    expect(source).not.toMatch(/x-forwarded-for|x-real-ip|cf-connecting-ip/i)
  })
})

describe('contractor portal settings: authorization by role', () => {
  const authorization = new AuthorizationService()
  const roles = Object.keys(COMPANY_ROLE_PERMISSIONS) as (keyof typeof COMPANY_ROLE_PERMISSIONS)[]

  function contextOf(role: keyof typeof COMPANY_ROLE_PERMISSIONS) {
    return {
      identity: {
        companyIdClaim: COMPANY_ID,
        externalIdentityId: '00000000-0000-4000-8000-000000000004',
        issuer: 'https://issuer.test',
        platformAdmin: false,
        serviceAccount: false,
        subject: role,
        userId: USER_ID,
      },
      scope: { ...MANAGER_CONTEXT, permissions: resolveCompanyPermissions([role]), roles: [role] },
    }
  }

  function failureOf(attempt: () => void): unknown {
    try {
      attempt()
    } catch (error) {
      return error
    }
    return undefined
  }

  test('only roles that hold settings.manage pass; every other role gets 403 from the real service', () => {
    const routes = settingsRoutes(fakePort(NO_ROW).port)

    for (const role of roles) {
      const holdsPermission = resolveCompanyPermissions([role]).has('settings.manage')
      for (const route of routes) {
        const failure = failureOf(() => authorization.authorize(contextOf(role), route.policy))
        if (holdsPermission) {
          expect(failure, `${role} ${route.method}`).toBeUndefined()
          continue
        }
        expect((failure as ApiError).status, `${role} ${route.method}`).toBe(403)
      }
    }
    expect(resolveCompanyPermissions(['company-admin']).has('settings.manage')).toBe(true)
  })
})

describe('contractor portal features (spec 354 B4, GET /client/me/portal-features)', () => {
  function featuresRoute(port: ContractorPortalSettingsPort, pickupsEnabled = false) {
    const [route] = createContractorPortalFeaturesRoutes({
      readPortalFeatures: createReadContractorPortalFeaturesUseCase({
        readPickupsEnabled: async () => pickupsEnabled,
        settings: port,
      }),
    })
    if (route === undefined) throw new Error('missing route')
    return route
  }

  test('answers only the five values, for the context company, under deliveries.track', async () => {
    const { finds, port } = fakePort({
      ...VALID_BODY,
      companyId: OTHER_COMPANY_ID,
      updatedAt: UPDATED_AT,
      updatedByUserId: USER_ID,
    } as unknown as ContractorPortalStoredSettings)
    const route = featuresRoute(port, true)
    const response = await route.execute({
      context: { identity: undefined, scope: MANAGER_CONTEXT } as never,
      correlationId: 'features',
      pathParameters: {},
      request: new Request('http://api.test/client/me/portal-features'),
    })

    expect(route.pathname).toBe('/client/me/portal-features')
    expect(route.policy).toEqual({ permission: 'deliveries.track', scope: 'company' })
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await readData(response)).toEqual({ ...VALID_BODY, pickupsEnabled: true })
    expect(finds).toEqual([{ companyId: COMPANY_ID }])
  })

  test('without a row everything is off, so a feature route answers 404 until the team turns it on', async () => {
    const response = await featuresRoute(fakePort(NO_ROW).port).execute({
      context: { identity: undefined, scope: MANAGER_CONTEXT } as never,
      correlationId: 'features',
      pathParameters: {},
      request: new Request('http://api.test/client/me/portal-features'),
    })

    expect(await readData(response)).toEqual({
      assistantEnabled: false,
      coverageCitiesEnabled: false,
      inactiveRecipientDays: 30,
      pickupsEnabled: false,
      recommendationsEnabled: false,
    })
  })
})
