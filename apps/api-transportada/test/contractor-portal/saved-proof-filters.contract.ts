/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Filtros salvos do modal de PDF de comprovantes: por usuário, na tabela genérica de preferências, com a chave
 * fixa no servidor.
 */
import { readSavedProofFilters } from '../../src/contractor-portal/domain/contractor-saved-proof-filter.policy.js'
import { describe, expect, test } from 'bun:test'

import { createContractorSavedProofFilters } from '../../src/contractor-portal/application/contractor-saved-proof-filters.use-case.js'
import {
  SAVED_PROOF_FILTERS_MAX,
  SAVED_PROOF_FILTERS_VIEW_KEY,
} from '../../src/contractor-portal/domain/contractor-saved-proof-filter.policy.js'
import { createContractorSavedProofFilterRoutes } from '../../src/contractor-portal/presentation/contractor-saved-proof-filters.routes.js'
import { HealthService } from '../../src/health/health.service.js'
import { createRequestHandler } from '../../src/http/request-handler.service.js'
import { createRouter } from '../../src/http/router.service.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import type { AuthenticatedIdentity } from '../../src/identity/domain/authenticated-identity.js'
import type {
  AuthenticatedContext,
  CompanyContext,
} from '../../src/identity/domain/tenant-context.js'
import { stubCompanyFiscalEnvironment } from '../fixtures/company-fiscal-environment.fixture.js'
import { appliedMigrations } from '../fixtures/health.fixture.js'
import { stubUserPictureExistence } from '../fixtures/user-picture-existence.fixture.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000002'
const USER_ID = '00000000-0000-4000-8000-000000000001'
const ORIGIN = 'http://127.0.0.1:53100'

function buildContext(permissions: readonly string[]): AuthenticatedContext<CompanyContext> {
  return {
    identity: {
      companyIdClaim: COMPANY_ID,
      externalIdentityId: crypto.randomUUID(),
      issuer: 'https://issuer.test',
      platformAdmin: false,
      serviceAccount: false,
      subject: 'contractor-proof-http',
      userId: USER_ID,
    } satisfies AuthenticatedIdentity,
    scope: {
      companyId: COMPANY_ID,
      kind: 'company',
      membershipId: crypto.randomUUID(),
      permissions: new Set(permissions),
      roles: ['contractor'],
      userId: USER_ID,
    },
  } as AuthenticatedContext<CompanyContext>
}

type Stored = {
  companyId: string
  preferences: Record<string, unknown>
  userId: string
  viewKey: string
}

function filter(id: string, name: string) {
  return {
    advanced: {
      connector: 'and',
      groups: [
        {
          connector: 'or',
          conditions: [{ field: 'recipientCity', operator: 'contains', value: 'Franca' }],
        },
      ],
    },
    id,
    mode: 'advanced',
    name,
    numberFrom: '48000',
    numberTo: '',
    simple: {
      amountOperator: 'gte',
      amountValue: '',
      contractor: '',
      emitterName: '',
      emitterTaxId: '',
      issuedFrom: '',
      issuedTo: '',
      recipientCity: '',
      recipientName: '',
      recipientState: '',
    },
  }
}

function createFixture(permissions: readonly string[] = ['deliveries.track']) {
  const store = new Map<string, Stored>()
  const keyOf = (input: { companyId: string; userId: string; viewKey: string }) =>
    `${input.companyId}|${input.userId}|${input.viewKey}`
  const filters = createContractorSavedProofFilters({
    reader: {
      find: async (input) => {
        const found = store.get(keyOf(input))
        return found === undefined ? null : { preferences: found.preferences, updatedAt: 'now' }
      },
    },
    writer: {
      save: async (input) => {
        store.set(keyOf(input), { ...input })
        return { preferences: input.preferences, updatedAt: 'now' }
      },
    },
  })
  const context = buildContext(permissions)
  const router = createRouter({
    authentication: { authenticate: async () => context.identity },
    authorization: new AuthorizationService(),
    companyFiscalEnvironment: stubCompanyFiscalEnvironment(),
    healthService: new HealthService({
      database: { async close() {}, healthCheck: async () => ({ healthy: true }) },
      identityReadiness: { checkReadiness: async () => true },
      migrationStatus: appliedMigrations(),
    }),
    rateLimitWindows: { consume: async () => ({ allowed: true }) },
    routes: [...createContractorSavedProofFilterRoutes({ filters })],
    tenantContext: { resolveCompany: async () => context },
    userPictureExistence: stubUserPictureExistence(),
  })
  const handle = createRequestHandler({
    createCorrelationId: () => crypto.randomUUID(),
    frontendOrigins: [ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 30,
    router,
  })
  function call(method: string, body?: unknown): Promise<Response> {
    return handle(
      new Request(`${ORIGIN}/client/me/proof-export-filters`, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: {
          authorization: 'Bearer x',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        method,
      }),
      { timeout() {} },
    )
  }
  return { call, store }
}

describe('filtros salvos do PDF de comprovantes', () => {
  test('sem nada salvo a lista é vazia; salvar guarda sob a chave fixa, do usuário e da empresa do contexto', async () => {
    const fixture = createFixture()

    const empty = await fixture.call('GET')
    const saved = await fixture.call('PUT', { filters: [filter('a1', 'Franca grandes')] })
    const read = await fixture.call('GET')

    expect(await empty.json()).toEqual({ data: { filters: [] } })
    expect(saved.status).toBe(200)
    expect(
      ((await read.json()) as { data: { filters: { name: string }[] } }).data.filters,
    ).toMatchObject([{ id: 'a1', name: 'Franca grandes' }])
    const [only] = [...fixture.store.values()]
    expect([fixture.store.size, only?.viewKey, only?.companyId, only?.userId]).toEqual([
      1,
      SAVED_PROOF_FILTERS_VIEW_KEY,
      COMPANY_ID,
      USER_ID,
    ])
  })

  test('filtro salvo antes da data de emissão e do CNPJ do emitente continua legível, com os campos novos vazios', () => {
    const { emitterTaxId, issuedFrom, issuedTo, ...oldSimple } = filter('a1', 'Antigo').simple
    expect([emitterTaxId, issuedFrom, issuedTo]).toEqual(['', '', ''])
    const read = readSavedProofFilters({
      filters: [{ ...filter('a1', 'Antigo'), simple: oldSimple }],
    })
    expect(read.filters).toHaveLength(1)
    expect(read.filters[0]?.simple).toMatchObject({
      emitterTaxId: '',
      issuedFrom: '',
      issuedTo: '',
    })
  })

  test('o payload não escolhe chave, empresa nem usuário: campo a mais é 400 e nada é gravado', async () => {
    const fixture = createFixture()

    const responses = await Promise.all([
      fixture.call('PUT', { filters: [], viewKey: 'x' }),
      fixture.call('PUT', { companyId: COMPANY_ID, filters: [] }),
      fixture.call('PUT', { filters: [{ ...filter('a', 'n'), userId: USER_ID }] }),
    ])

    expect(responses.map((response) => response.status)).toEqual([400, 400, 400])
    expect(fixture.store.size).toBe(0)
  })

  test('valida nome, id, limites, campo e operador; repetidos são 400', async () => {
    const fixture = createFixture()
    const many = Array.from({ length: SAVED_PROOF_FILTERS_MAX + 1 }, (_, index) =>
      filter(`id${index}`, `Filtro ${index}`),
    )
    const badField = filter('b', 'campo')
    const first = badField.advanced.groups[0]?.conditions[0]
    if (first !== undefined) first.field = 'status'

    const responses = await Promise.all([
      fixture.call('PUT', { filters: many }),
      fixture.call('PUT', { filters: [filter('a', '   ')] }),
      fixture.call('PUT', { filters: [filter('a b', 'x')] }),
      fixture.call('PUT', { filters: [filter('a', 'x'), filter('a', 'y')] }),
      fixture.call('PUT', { filters: [filter('a', 'Igual'), filter('b', 'igual')] }),
      fixture.call('PUT', { filters: [filter('a', 'x'.repeat(61))] }),
      fixture.call('PUT', { filters: [badField] }),
    ])

    expect(responses.map((response) => response.status)).toEqual([
      400, 400, 400, 400, 400, 400, 400,
    ])
    expect(fixture.store.size).toBe(0)
  })

  test('sem a permissão do portal é 403; guardado quebrado volta como lista vazia', async () => {
    const denied = createFixture([])
    expect((await denied.call('GET')).status).toBe(403)
    expect((await denied.call('PUT', { filters: [] })).status).toBe(403)

    const fixture = createFixture()
    await fixture.call('PUT', { filters: [filter('a', 'x')] })
    const [stored] = [...fixture.store.values()]
    if (stored !== undefined) stored.preferences = { filters: [{ lixo: true }] }
    expect(await (await fixture.call('GET')).json()).toEqual({ data: { filters: [] } })
  })
})
