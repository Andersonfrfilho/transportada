/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: as rotas do pedido de PDF de comprovantes — do portal (`deliveries.track`) e da equipe
 * (`settings.manage`). Nenhuma lê recorte, documento ou empresa do payload.
 */
import { describe, expect, test } from 'bun:test'

import {
  ContractorProofExportInFlightLimitError,
  PortalProofExportNotFoundError,
} from '../../src/contractor-portal/domain/contractor-portal.error.js'
import {
  createContractorProofExportAdminRoutes,
  createContractorProofExportRoutes,
} from '../../src/contractor-portal/presentation/contractor-proof-export.routes.js'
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
const EXPORT_ID = '00000000-0000-4000-8000-000000000a01'

const VIEW = {
  createdAt: '2026-12-03T12:00:00.000Z',
  expiresAt: null,
  failureCode: null,
  filter: { from: '2026-11-01T03:00:00.000Z', until: '2026-12-01T03:00:00.000Z' },
  id: EXPORT_ID,
  proofCount: 3,
  readyAt: null,
  status: 'pending',
} as const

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

function createFixture(permissions: readonly string[] = ['deliveries.track', 'settings.manage']) {
  const requests: Record<string, unknown>[] = []
  const links: string[] = []
  const archives: string[][] = []
  const retried: string[][] = []
  const previews: Record<string, unknown>[] = []
  const adminQueries: Record<string, unknown>[] = []
  let isCreated = true
  let requestFailure: Error | undefined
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
    routes: [
      ...createContractorProofExportRoutes({
        archive: async ({ exportIds }) => {
          archives.push([...exportIds])
          if (exportIds.some((id) => id !== EXPORT_ID)) throw new PortalProofExportNotFoundError()
          return {
            fileName: 'comprovantes-20261203.zip',
            stream: new Response('zip').body as ReadableStream<Uint8Array>,
          }
        },
        link: async ({ exportId }) => {
          links.push(exportId)
          if (exportId !== EXPORT_ID) throw new PortalProofExportNotFoundError()
          return { expiresAt: '2026-12-03T12:05:00.000Z', url: 'https://bucket.test/signed' }
        },
        list: async () => [VIEW],
        preview: async (input) => {
          previews.push({
            batchSize: input.batchSize,
            numberFrom: input.filter.numberFrom,
            numberTo: input.filter.numberTo,
            status: input.filter.status,
          })
          return {
            batchCount: 17,
            batchSize: input.batchSize ?? 100,
            maxBatchSize: 100,
            noteCount: 1607,
            proofCount: 1607,
            sample: [],
            truncated: false,
          }
        },
        request: async (input) => {
          if (requestFailure !== undefined) throw requestFailure
          requests.push({
            batch: input.batch,
            filter: input.filter,
            from: input.period.from.toISOString(),
          })
          return { created: isCreated, view: VIEW }
        },
        retry: async ({ exportId }) => {
          if (exportId !== EXPORT_ID) throw new PortalProofExportNotFoundError()
          return { created: true, view: VIEW }
        },
      }),
      ...createContractorProofExportAdminRoutes({
        list: async (input) => {
          adminQueries.push({
            page: input.page,
            perPage: input.perPage,
            search: input.search,
            status: input.status,
          })
          return { rows: [], total: 0 }
        },
        retryMany: async ({ ids }) => {
          retried.push([...ids])
          return ids.map((id) => ({ id, newId: null, outcome: 'not_found' as const }))
        },
      }),
    ],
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
  function call(method: string, path: string, body?: unknown): Promise<Response> {
    return handle(
      new Request(`${ORIGIN}${path}`, {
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
  return {
    adminQueries,
    archives,
    call,
    links,
    previews,
    requests,
    retried,
    failRequestWith: (error: Error) => {
      requestFailure = error
    },
    setCreated: (value: boolean) => {
      isCreated = value
    },
  }
}

describe('rotas do pedido de PDF de comprovantes (spec 354 D1)', () => {
  test('POST responde 201 para pedido novo e 200 para o existente, sem cache', async () => {
    const fixture = createFixture()

    const created = await fixture.call(
      'POST',
      '/client/me/delivery-proof-exports?from=2026-11-01&to=2026-11-30&status=delivered',
    )
    fixture.setCreated(false)
    const existing = await fixture.call(
      'POST',
      '/client/me/delivery-proof-exports?from=2026-11-01&to=2026-11-30',
    )

    expect(created.status).toBe(201)
    expect(existing.status).toBe(200)
    expect(created.headers.get('cache-control')).toBe('no-store')
    expect(fixture.requests[0]).toEqual({
      batch: undefined,
      filter: { search: undefined, status: 'delivered' },
      from: '2026-11-01T03:00:00.000Z',
    })
  })

  test('POST com lote repassa índice e tamanho; lote sem número ou tamanho fora do teto é 400', async () => {
    const fixture = createFixture()

    const batch = await fixture.call(
      'POST',
      '/client/me/delivery-proof-exports?from=2026-11-01&to=2026-11-30&batch=3&batchSize=50',
    )
    const defaultSize = await fixture.call(
      'POST',
      '/client/me/delivery-proof-exports?from=2026-11-01&to=2026-11-30&batch=2',
    )
    const invalid = await Promise.all([
      fixture.call('POST', '/client/me/delivery-proof-exports?batchSize=50'),
      fixture.call('POST', '/client/me/delivery-proof-exports?batch=1&batchSize=101'),
      fixture.call('POST', '/client/me/delivery-proof-exports?batch=0'),
    ])

    expect(batch.status).toBe(201)
    expect(defaultSize.status).toBe(201)
    expect(fixture.requests.map((request) => request.batch)).toEqual([
      { index: 3, size: 50 },
      { index: 2, size: 100 },
    ])
    expect(invalid.map((response) => response.status)).toEqual([400, 400, 400])
  })

  test('a prévia responde o total do filtro e os lotes, sem cache, e recusa tamanho fora do teto', async () => {
    const fixture = createFixture()

    const response = await fixture.call(
      'GET',
      '/client/me/delivery-proof-exports/preview?from=2026-11-01&to=2026-11-30&status=delivered&batchSize=100',
    )
    const tooBig = await fixture.call(
      'GET',
      '/client/me/delivery-proof-exports/preview?batchSize=500',
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect((await response.json()) as { data: { proofCount: number } }).toMatchObject({
      data: { batchCount: 17, proofCount: 1607 },
    })
    expect(fixture.previews).toEqual([
      { batchSize: 100, numberFrom: undefined, numberTo: undefined, status: 'delivered' },
    ])
    expect(tooBig.status).toBe(400)
  })

  test('a faixa de número chega ao caso de uso; faixa invertida, zero e texto são 400', async () => {
    const fixture = createFixture()

    const ok = await fixture.call(
      'GET',
      '/client/me/delivery-proof-exports/preview?numberFrom=48000&numberTo=48500',
    )
    const onlyFrom = await fixture.call(
      'GET',
      '/client/me/delivery-proof-exports/preview?numberFrom=10',
    )
    const bad = await Promise.all(
      ['numberFrom=500&numberTo=100', 'numberFrom=0', 'numberTo=abc', 'numberFrom=1234567890'].map(
        (query) => fixture.call('GET', `/client/me/delivery-proof-exports/preview?${query}`),
      ),
    )

    expect(ok.status).toBe(200)
    expect(onlyFrom.status).toBe(200)
    expect(fixture.previews).toMatchObject([
      { numberFrom: 48000, numberTo: 48500 },
      { numberFrom: 10, numberTo: undefined },
    ])
    expect(bad.map((response) => response.status)).toEqual([400, 400, 400, 400])
  })

  test('período e filtro inválidos são 400 antes do caso de uso', async () => {
    const fixture = createFixture()

    const responses = await Promise.all([
      fixture.call('POST', '/client/me/delivery-proof-exports?from=ontem'),
      fixture.call('POST', '/client/me/delivery-proof-exports?status=qualquer'),
    ])

    expect(responses.map((response) => response.status)).toEqual([400, 400])
    expect(fixture.requests).toEqual([])
  })

  test('a lista e o link respondem; id que não é uuid não casa a rota e id alheio é 404 com o mesmo código', async () => {
    const fixture = createFixture()

    const list = await fixture.call('GET', '/client/me/delivery-proof-exports')
    const link = await fixture.call('GET', `/client/me/delivery-proof-exports/${EXPORT_ID}/link`)
    const invalid = await fixture.call('GET', '/client/me/delivery-proof-exports/abc/link')
    const foreign = await fixture.call(
      'GET',
      '/client/me/delivery-proof-exports/00000000-0000-4000-8000-000000000bbb/link',
    )
    const foreignRetry = await fixture.call(
      'POST',
      '/client/me/delivery-proof-exports/00000000-0000-4000-8000-000000000bbb/retry',
    )

    expect(list.status).toBe(200)
    expect(link.status).toBe(200)
    expect(((await link.json()) as { data: { url: string } }).data.url).toBe(
      'https://bucket.test/signed',
    )
    expect(invalid.status).toBe(404)
    expect([foreign.status, foreignRetry.status]).toEqual([404, 404])
    const codes = await Promise.all(
      [foreign, foreignRetry].map(
        async (response) => ((await response.json()) as { error: { code: string } }).error.code,
      ),
    )
    expect(new Set(codes)).toEqual(new Set(['PORTAL_PROOF_EXPORT_NOT_FOUND']))
  })

  test('pedidos em andamento demais: 429 com código estável (T5.2 B5)', async () => {
    const fixture = createFixture()
    fixture.failRequestWith(new ContractorProofExportInFlightLimitError())

    const response = await fixture.call(
      'POST',
      '/client/me/delivery-proof-exports?from=2026-11-01&to=2026-11-30',
    )

    expect(response.status).toBe(429)
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'CONTRACTOR_PROOF_EXPORT_TOO_MANY_IN_FLIGHT',
    )
  })

  test('gerar de novo responde 201 com o pedido novo', async () => {
    const fixture = createFixture()

    const response = await fixture.call(
      'POST',
      `/client/me/delivery-proof-exports/${EXPORT_ID}/retry`,
    )

    expect(response.status).toBe(201)
  })

  test('o ZIP responde o arquivo sem cache; id alheio é 404, e corpo fora do molde ou com mais de 12 ids é 400', async () => {
    const fixture = createFixture()
    const path = '/client/me/delivery-proof-exports/archive'

    const ok = await fixture.call('POST', path, { ids: [EXPORT_ID] })
    const foreign = await fixture.call('POST', path, {
      ids: [EXPORT_ID, '00000000-0000-4000-8000-000000000bbb'],
    })
    const invalid = await Promise.all([
      fixture.call('POST', path, { ids: [] }),
      fixture.call('POST', path, { ids: ['abc'] }),
      fixture.call('POST', path, { ids: [EXPORT_ID], companyId: COMPANY_ID }),
      fixture.call('POST', path, {
        ids: Array.from(
          { length: 13 },
          (_, index) => `00000000-0000-4000-8000-0000000c${String(index).padStart(4, '0')}`,
        ),
      }),
    ])

    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toBe('application/zip')
    expect(ok.headers.get('content-disposition')).toBe(
      'attachment; filename="comprovantes-20261203.zip"',
    )
    expect(ok.headers.get('cache-control')).toBe('no-store')
    expect(await ok.text()).toBe('zip')
    expect(foreign.status).toBe(404)
    expect(invalid.map((response) => response.status)).toEqual([400, 400, 400, 400])
    expect(fixture.archives).toHaveLength(2)
  })

  test('as rotas do portal exigem deliveries.track', async () => {
    const fixture = createFixture(['settings.manage'])

    const responses = await Promise.all([
      fixture.call('POST', '/client/me/delivery-proof-exports'),
      fixture.call('GET', '/client/me/delivery-proof-exports'),
      fixture.call('GET', `/client/me/delivery-proof-exports/${EXPORT_ID}/link`),
      fixture.call('POST', `/client/me/delivery-proof-exports/${EXPORT_ID}/retry`),
      fixture.call('POST', '/client/me/delivery-proof-exports/archive', { ids: [EXPORT_ID] }),
    ])

    expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403, 403])
    expect(fixture.requests).toEqual([])
  })

  test('as rotas da equipe exigem settings.manage', async () => {
    const fixture = createFixture(['deliveries.track'])

    const responses = await Promise.all([
      fixture.call('GET', '/contractor-portal/proof-exports'),
      fixture.call('POST', '/contractor-portal/proof-exports/retries', { ids: [EXPORT_ID] }),
    ])

    expect(responses.map((response) => response.status)).toEqual([403, 403])
    expect(fixture.retried).toEqual([])
  })

  test('a lista da equipe pagina no servidor, devolve o total e recusa filtro desconhecido', async () => {
    const fixture = createFixture()

    const ok = await fixture.call(
      'GET',
      '/contractor-portal/proof-exports?page=2&perPage=50&status=failed&search=%20aurora%20',
    )
    const blankSearch = await fixture.call('GET', '/contractor-portal/proof-exports?search=%20%20')
    const longSearch = await fixture.call(
      'GET',
      `/contractor-portal/proof-exports?search=${'a'.repeat(101)}`,
    )
    const tooMany = await fixture.call('GET', '/contractor-portal/proof-exports?perPage=101')
    const unknown = await fixture.call('GET', '/contractor-portal/proof-exports?companyId=x')
    const badStatus = await fixture.call('GET', '/contractor-portal/proof-exports?status=done')

    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ data: [], pagination: { page: 2, perPage: 50, total: 0 } })
    expect([tooMany.status, unknown.status, badStatus.status, longSearch.status]).toEqual([
      400, 400, 400, 400,
    ])
    expect(blankSearch.status).toBe(200)
    expect(fixture.adminQueries).toEqual([
      { page: 2, perPage: 50, search: 'aurora', status: 'failed' },
      { page: 1, perPage: 20, search: undefined, status: undefined },
    ])
  })

  test('o reprocesso em massa aceita até 100 ids, sem repetidos, e devolve o resumo por item', async () => {
    const fixture = createFixture()

    const ok = await fixture.call('POST', '/contractor-portal/proof-exports/retries', {
      ids: [EXPORT_ID, EXPORT_ID],
    })
    const empty = await fixture.call('POST', '/contractor-portal/proof-exports/retries', {
      ids: [],
    })
    const tooMany = await fixture.call('POST', '/contractor-portal/proof-exports/retries', {
      ids: Array.from({ length: 101 }, () => crypto.randomUUID()),
    })
    const extra = await fixture.call('POST', '/contractor-portal/proof-exports/retries', {
      companyId: 'x',
      ids: [EXPORT_ID],
    })

    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({
      data: [{ id: EXPORT_ID, newId: null, outcome: 'not_found' }],
    })
    expect([empty.status, tooMany.status, extra.status]).toEqual([400, 400, 400])
    expect(fixture.retried).toEqual([[EXPORT_ID]])
  })

  test('o pedido e o gerar de novo gastam o balde do portal e o reprocesso em massa o da equipe', () => {
    const portal = createContractorProofExportRoutes({} as never)
    const admin = createContractorProofExportAdminRoutes({} as never)

    const limited = Object.fromEntries(
      [...portal, ...admin].map((route) => [`${route.method} ${route.pathname}`, route.rateLimit]),
    )
    const bucket = {
      maxRequests: 10,
      scope: 'contractor-proof-export',
      store: 'postgres',
      windowSeconds: 300,
    } as const

    expect(limited).toEqual({
      'GET /client/me/delivery-proof-exports': undefined,
      'GET /client/me/delivery-proof-exports/:id/link': undefined,
      'POST /client/me/delivery-proof-exports/archive': {
        maxRequests: 10,
        scope: 'contractor-proof-export-archive',
        store: 'postgres',
        windowSeconds: 300,
      },
      'GET /client/me/delivery-proof-exports/preview': {
        maxRequests: 30,
        scope: 'contractor-proof-export-preview',
        store: 'postgres',
        windowSeconds: 300,
      },
      'GET /contractor-portal/proof-exports': undefined,
      'POST /client/me/delivery-proof-exports': bucket,
      'POST /client/me/delivery-proof-exports/:id/retry': bucket,
      'POST /contractor-portal/proof-exports/retries': {
        maxRequests: 10,
        scope: 'contractor-proof-export-admin',
        store: 'postgres',
        windowSeconds: 300,
      },
    })
  })
})
