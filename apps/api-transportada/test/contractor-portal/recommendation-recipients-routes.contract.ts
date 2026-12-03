/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T3.2: `GET /client/me/recommendations/recipients` — recurso desligado é 404 sem consulta, o recorte vem só do
 * vínculo, o prazo de inativo vem da configuração da empresa, página/ordenação/busca são listas fechadas e o payload
 * não leva documento nem campo excedente.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import type { ContractorPortalStoredSettings } from '../../src/companies/application/contractor-portal-settings.port.js'
import type { ContractorPortalRepositoryPort } from '../../src/contractor-portal/application/contractor-portal.types.js'
import type { ContractorServedRecipients } from '../../src/contractor-portal/application/contractor-recommendation.types.js'
import { createReadContractorServedRecipientsUseCase } from '../../src/contractor-portal/application/read-contractor-recommendations.use-case.js'
import { resolveContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import { createContractorRecommendationRoutes } from '../../src/contractor-portal/presentation/contractor-recommendation.routes.js'
import { createRequestHandler } from '../../src/http/request-handler.service.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  authenticatedContext,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
} from '../fixtures/freight-region-http.fixture.js'

const TRACK_PERMISSIONS: CompanyContext['permissions'] = new Set(['deliveries.track'] as const)
const PATH = '/client/me/recommendations/recipients'
const NOW = new Date('2026-12-02T12:00:00.000Z')

const RESULT: ContractorServedRecipients = {
  inactiveDays: 45,
  page: 1,
  perPage: 20,
  rows: [
    {
      city: 'Ribeirão Preto/SP',
      daysSinceLastOrder: 92,
      delivered: 0,
      deliveredValue: '0.00',
      isInactive: true,
      label: 'Casa Velha',
      lastDeliveredAt: '2026-09-05T10:00:00.000Z',
      lastOrderAt: '2026-09-01T06:00:00.000Z',
      pin: { latitude: -21.1, longitude: -47.8 },
    },
  ],
  total: 1,
}

function settingsWith(
  patch: Partial<ContractorPortalStoredSettings>,
  finds: unknown[] = [],
): { find: () => Promise<ContractorPortalStoredSettings>; save: () => Promise<never> } {
  return {
    find: async () => {
      finds.push('find')
      return {
        assistantEnabled: false,
        coverageCitiesEnabled: false,
        inactiveRecipientDays: 45,
        recommendationsEnabled: true,
        updatedAt: null,
        ...patch,
      }
    },
    save: async () => {
      throw new Error('never saves')
    },
  }
}

function createFixture(options: {
  readonly permissions?: CompanyContext['permissions']
  readonly result?: unknown
  readonly settings?: Partial<ContractorPortalStoredSettings>
}) {
  const repositoryCalls: unknown[] = []
  const repository = {
    listServedRecipients: async (input: unknown) => {
      repositoryCalls.push(input)
      return (options.result ?? RESULT) as ContractorServedRecipients
    },
    resolveScope: async () =>
      resolveContractorScope([{ contractorId: 'c1', taxId: '12345678901' }]),
  } as unknown as ContractorPortalRepositoryPort
  const useCase = createReadContractorServedRecipientsUseCase({
    clock: () => NOW,
    repository,
    settings: settingsWith(options.settings ?? {}),
  })
  const handle = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(options.permissions ?? TRACK_PERMISSIONS),
      routes: createContractorRecommendationRoutes({
        readCoverageCities: {
          execute: async () => {
            throw new Error('not used')
          },
        },
        readServedRecipients: { execute: (input) => useCase(input) },
      }),
    }),
  })

  return { handle: (request: Request) => handle(request, { timeout() {} }), repositoryCalls }
}

function collectKeys(value: unknown): readonly string[] {
  if (Array.isArray(value)) return value.flatMap(collectKeys)
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, nested]) => [key, ...collectKeys(nested)])
}

describe('clientes atendidos: a rota e o caso de uso (spec 354 T3.2)', () => {
  test('devolve o payload fechado, sem cache e sem campo de documento', async () => {
    const fixture = createFixture({})

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `${PATH}?from=2026-11-01&to=2026-11-30&taxId=123` }),
    )
    const body = (await response.json()) as { data: Record<string, unknown> }

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(Object.keys(body.data).sort()).toEqual([
      'inactiveDays',
      'page',
      'perPage',
      'rows',
      'total',
    ])
    const forbidden = ['taxId', 'cnpj', 'document', 'key', 'contractorId', 'companyId', 'accessKey']
    expect(collectKeys(body).filter((key) => forbidden.includes(key))).toEqual([])
  })

  test('recurso desligado é 404 e a consulta nem roda; ligado, a consulta recebe o vínculo e o N da empresa', async () => {
    const off = createFixture({ settings: { recommendationsEnabled: false } })
    const on = createFixture({})

    const refused = await off.handle(jsonRequest({ method: 'GET', path: PATH }))
    await on.handle(jsonRequest({ method: 'GET', path: `${PATH}?from=2026-11-01&to=2026-11-30` }))

    expect(refused.status).toBe(404)
    expect(off.repositoryCalls).toEqual([])
    expect(on.repositoryCalls).toHaveLength(1)
    expect(on.repositoryCalls[0]).toMatchObject({
      inactiveDays: 45,
      now: NOW,
      scope: { contractorIds: ['c1'], taxIds: ['12345678901'] },
    })
  })

  test('as cidades de cobertura ligadas não ligam a lista: só recommendationsEnabled conta', async () => {
    const fixture = createFixture({
      settings: { coverageCitiesEnabled: true, recommendationsEnabled: false },
    })

    const response = await fixture.handle(jsonRequest({ method: 'GET', path: PATH }))

    expect(response.status).toBe(404)
  })

  test('página, ordenação e busca chegam como lista fechada; o padrão põe quem esfriou primeiro', async () => {
    const fixture = createFixture({})

    await fixture.handle(jsonRequest({ method: 'GET', path: PATH }))
    await fixture.handle(
      jsonRequest({
        method: 'GET',
        path: `${PATH}?page=3&perPage=100&sort=deliveredValue&direction=desc&q=%20aurora%20&inactive=true`,
      }),
    )

    const [first, second] = fixture.repositoryCalls as { filter: unknown }[]
    expect(first?.filter).toEqual({
      direction: 'asc',
      onlyInactive: false,
      page: 1,
      perPage: 20,
      search: undefined,
      sort: 'lastOrderAt',
    })
    expect(second?.filter).toEqual({
      direction: 'desc',
      onlyInactive: true,
      page: 3,
      perPage: 100,
      search: 'aurora',
      sort: 'deliveredValue',
    })
  })

  test('pedido inválido é 400 e nada é lido: página zero, tamanho acima de 100, ordenação fora da lista, busca longa', async () => {
    const fixture = createFixture({})
    const invalid = await Promise.all(
      [
        `${PATH}?page=0`,
        `${PATH}?perPage=101`,
        `${PATH}?sort=taxId`,
        `${PATH}?direction=sideways`,
        `${PATH}?inactive=maybe`,
        `${PATH}?q=${'x'.repeat(81)}`,
        `${PATH}?from=2026-11-30&to=2026-11-01`,
        `${PATH}?page=1;drop`,
      ].map((path) => fixture.handle(jsonRequest({ method: 'GET', path }))),
    )

    expect(invalid.map((response) => response.status)).toEqual(Array(8).fill(400))
    expect(fixture.repositoryCalls).toEqual([])
  })

  test('sem deliveries.track é 403 e nada é lido', async () => {
    const fixture = createFixture({ permissions: new Set(['invoices.read'] as const) })

    const response = await fixture.handle(jsonRequest({ method: 'GET', path: PATH }))

    expect(response.status).toBe(403)
    expect(fixture.repositoryCalls).toEqual([])
  })

  test('campo excedente ou valor como número no resultado não sai: a resposta é 500 sem o conteúdo', async () => {
    const withExtra = createFixture({
      result: { ...RESULT, rows: [{ ...RESULT.rows[0], taxId: '11111111000191' }] },
    })
    const withNumber = createFixture({
      result: { ...RESULT, rows: [{ ...RESULT.rows[0], deliveredValue: 12.5 }] },
    })

    const first = await withExtra.handle(jsonRequest({ method: 'GET', path: PATH }))
    const second = await withNumber.handle(jsonRequest({ method: 'GET', path: PATH }))

    expect([first.status, second.status]).toEqual([500, 500])
    expect(await first.text()).not.toContain('11111111000191')
  })

  test('por texto de fonte: nada do recorte vem da requisição e a consulta usa a base única', () => {
    const read = (relative: string) =>
      readFileSync(new URL(`../../src/contractor-portal/${relative}`, import.meta.url), 'utf8')
    const routes = read('presentation/contractor-recommendation.routes.ts')
    const useCase = read('application/read-contractor-recommendations.use-case.ts')
    const query = read('infrastructure/contractor-recommendation.query.ts')

    for (const forbidden of ['taxId', 'contractorId', "get('companyId')"]) {
      expect(routes).not.toContain(forbidden)
    }
    expect(useCase).toContain('repository.resolveScope({ context })')
    expect(query).toContain('withContractorScope(')
    expect(query).not.toContain('nfeDocuments.companyId')
    expect(query).not.toContain('nfeParticipants.taxId')
  })
})
