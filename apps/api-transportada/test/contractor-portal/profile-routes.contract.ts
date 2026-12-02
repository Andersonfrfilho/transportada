/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { createRequestHandler } from '../../src/http/request-handler.service.js'
import { ContractorNotBoundError } from '../../src/contractor-portal/domain/contractor-portal.error.js'
import { createReadContractorProfileUseCase } from '../../src/contractor-portal/application/read-contractor-profile.use-case.js'
import { createContractorProfileRoutes } from '../../src/contractor-portal/presentation/contractor-profile.routes.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  authenticatedContext,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
} from '../fixtures/freight-region-http.fixture.js'

const TRACK_PERMISSIONS: CompanyContext['permissions'] = new Set(['deliveries.track'] as const)

function createFixture(
  permissions: CompanyContext['permissions'],
  companies: readonly { displayName: string; taxId: string }[],
) {
  const readProfile = createReadContractorProfileUseCase({
    repository: { listProfileCompanies: async () => companies },
  })
  const handleRequest = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(permissions),
      routes: createContractorProfileRoutes({
        readProfile: { execute: (input) => readProfile(input) },
      }),
    }),
  })
  return (request: Request) => handleRequest(request, { timeout() {} })
}

describe('a rota de perfil do portal (spec 348 T10)', () => {
  test('publica só as empresas da conta e o estado do chat, sem id interno', async () => {
    const handle = createFixture(TRACK_PERMISSIONS, [
      { displayName: 'Empresa Exemplo', taxId: '12345678000199' },
    ])

    const response = await handle(jsonRequest({ method: 'GET', path: '/client/me/profile' }))

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const body = (await response.json()) as { data: Record<string, unknown> }
    expect(Object.keys(body.data).sort()).toEqual(['chatAuthorized', 'companies'])
    expect(body.data.chatAuthorized).toBeNull()
    const [company] = body.data.companies as readonly Record<string, unknown>[]
    expect(Object.keys(company ?? {}).sort()).toEqual(['displayName', 'taxId'])
  })

  test('recusa quem não tem deliveries.track', async () => {
    const handle = createFixture(new Set(), [{ displayName: 'X', taxId: '1' }])

    const response = await handle(jsonRequest({ method: 'GET', path: '/client/me/profile' }))

    expect(response.status).toBe(403)
  })

  test('conta sem vínculo é recusa, nunca perfil vazio', async () => {
    const readProfile = createReadContractorProfileUseCase({
      repository: { listProfileCompanies: async () => [] },
    })

    await expect(readProfile({ context: {} as CompanyContext })).rejects.toBeInstanceOf(
      ContractorNotBoundError,
    )
  })
})
