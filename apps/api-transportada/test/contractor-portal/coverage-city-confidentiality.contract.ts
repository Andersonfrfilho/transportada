/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T3.3 (B2-SEG): `GET /client/me/recommendations/coverage-cities` — precisa das duas chaves ligadas, o
 * recorte vem só do vínculo, o formato é fechado (cidade, UF, código, faixa) e a consulta nunca seleciona nome,
 * documento, valor nem contagem exata de outro contratante.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import type { ContractorPortalStoredSettings } from '../../src/companies/application/contractor-portal-settings.port.js'
import type { ContractorPortalRepositoryPort } from '../../src/contractor-portal/application/contractor-portal.types.js'
import type { ContractorCoverageCity } from '../../src/contractor-portal/application/contractor-recommendation.types.js'
import { createReadContractorCoverageCitiesUseCase } from '../../src/contractor-portal/application/read-contractor-recommendations.use-case.js'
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
const PATH = '/client/me/recommendations/coverage-cities'
const NOW = new Date('2026-12-02T12:00:00.000Z')

const CITIES: readonly ContractorCoverageCity[] = [
  { city: 'Franca', cityCode: '3516200', frequency: 'weekly', state: 'SP' },
  { city: 'Batatais', cityCode: '3505708', frequency: 'monthly', state: 'SP' },
]

function createFixture(options: {
  readonly cities?: unknown
  readonly permissions?: CompanyContext['permissions']
  readonly settings?: Partial<ContractorPortalStoredSettings>
}) {
  const repositoryCalls: unknown[] = []
  const repository = {
    listCoverageCities: async (input: unknown) => {
      repositoryCalls.push(input)
      return (options.cities ?? CITIES) as readonly ContractorCoverageCity[]
    },
    resolveScope: async () =>
      resolveContractorScope([{ contractorId: 'c1', taxId: '12345678901' }]),
  } as unknown as ContractorPortalRepositoryPort
  const useCase = createReadContractorCoverageCitiesUseCase({
    clock: () => NOW,
    repository,
    settings: {
      find: async () => ({
        assistantEnabled: false,
        coverageCitiesEnabled: true,
        inactiveRecipientDays: 30,
        recommendationsEnabled: true,
        updatedAt: null,
        ...options.settings,
      }),
      save: async () => {
        throw new Error('never saves')
      },
    },
  })
  const handle = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(options.permissions ?? TRACK_PERMISSIONS),
      routes: createContractorRecommendationRoutes({
        readCoverageCities: { execute: (input) => useCase(input) },
        readServedRecipients: {
          execute: async () => {
            throw new Error('not used')
          },
        },
      }),
    }),
  })

  return { handle: (request: Request) => handle(request, { timeout() {} }), repositoryCalls }
}

describe('cidades de cobertura: a rota e a confidencialidade (spec 354 T3.3, B2-SEG)', () => {
  test('devolve só cidade, UF, código e faixa, sem cache', async () => {
    const response = await createFixture({}).handle(jsonRequest({ method: 'GET', path: PATH }))
    const body = (await response.json()) as { data: { cities: Record<string, unknown>[] } }

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(Object.keys(body.data)).toEqual(['cities'])
    for (const city of body.data.cities) {
      expect(Object.keys(city).sort()).toEqual(['city', 'cityCode', 'frequency', 'state'])
    }
  })

  test('precisa das duas chaves: qualquer uma desligada é 404 e a consulta nem roda', async () => {
    const withoutCoverage = createFixture({ settings: { coverageCitiesEnabled: false } })
    const withoutRecommendations = createFixture({ settings: { recommendationsEnabled: false } })

    const first = await withoutCoverage.handle(jsonRequest({ method: 'GET', path: PATH }))
    const second = await withoutRecommendations.handle(jsonRequest({ method: 'GET', path: PATH }))

    expect([first.status, second.status]).toEqual([404, 404])
    expect([...withoutCoverage.repositoryCalls, ...withoutRecommendations.repositoryCalls]).toEqual(
      [],
    )
  })

  test('a consulta recebe só o vínculo; nada da requisição vira recorte', async () => {
    const fixture = createFixture({})

    await fixture.handle(
      jsonRequest({ method: 'GET', path: `${PATH}?taxId=99999999000199&companyId=x` }),
    )

    expect(fixture.repositoryCalls).toHaveLength(1)
    expect(fixture.repositoryCalls[0]).toMatchObject({
      now: NOW,
      scope: { contractorIds: ['c1'], taxIds: ['12345678901'] },
    })
  })

  test('sem deliveries.track é 403 e nada é lido', async () => {
    const fixture = createFixture({ permissions: new Set(['invoices.read'] as const) })

    const response = await fixture.handle(jsonRequest({ method: 'GET', path: PATH }))

    expect(response.status).toBe(403)
    expect(fixture.repositoryCalls).toEqual([])
  })

  test('campo excedente (nome, documento, contagem) ou frequência numérica não sai: 500 sem o conteúdo', async () => {
    const extras = [
      { ...CITIES[0], legalName: 'Cliente Secreto' },
      { ...CITIES[0], taxId: '99999999000199' },
      { ...CITIES[0], trips: 13 },
      { ...CITIES[0], frequency: 13 },
    ]

    for (const extra of extras) {
      const response = await createFixture({ cities: [extra] }).handle(
        jsonRequest({ method: 'GET', path: PATH }),
      )
      const text = await response.text()

      expect(response.status).toBe(500)
      expect(text).not.toContain('Cliente Secreto')
      expect(text).not.toContain('99999999000199')
    }
  })

  test('por texto de fonte: a consulta não seleciona nome, documento, valor, endereço nem chave de nota', () => {
    const read = (relative: string) =>
      readFileSync(new URL(`../../src/contractor-portal/${relative}`, import.meta.url), 'utf8')
    const source = read('infrastructure/contractor-coverage-city.query.ts')
    // T5.2 B2: o documento do destinatário só existe dentro do HAVING, para contar destinatários distintos.
    const recipientCount = 'count(distinct ${nfeParticipants.taxId})'
    expect(source.split(recipientCount)).toHaveLength(2)
    expect(source.slice(source.indexOf('.having('))).toContain(recipientCount)
    const query = source.replace(recipientCount, '')
    const routes = read('presentation/contractor-recommendation.routes.ts')

    for (const forbidden of [
      'legalName',
      'tradeName',
      'taxId',
      'totalValue',
      'addressKey',
      'accessKey',
      'street',
      'district',
      'postalCode',
    ]) {
      expect(query).not.toContain(forbidden)
    }
    expect(query).toContain('withContractorScope(')
    expect(routes).not.toContain('taxId')
    expect(routes.match(/rateLimit: RECOMMENDATION_RATE_LIMIT/gu)).toHaveLength(2)
  })
})
