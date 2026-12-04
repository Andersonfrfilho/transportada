/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B4: a rota numerada do contratante. A numeração é a ordem RELATIVA entre as paradas dele, a resposta
 * é fechada (nenhuma posição real, id de parada ou de viagem) e a parada de outro contratante nunca entra.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import { createReadContractorDeliveryRoutesUseCase } from '../../src/contractor-portal/application/read-contractor-delivery-routes.use-case.js'
import type { ContractorPortalRepositoryPort } from '../../src/contractor-portal/application/contractor-portal.types.js'
import {
  buildContractorDeliveryRoutes,
  type ContractorDeliveryRoute,
  type ContractorRouteRow,
} from '../../src/contractor-portal/domain/contractor-delivery-route.policy.js'
import { resolveContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import { createContractorDeliveryRouteRoutes } from '../../src/contractor-portal/presentation/contractor-delivery-route.routes.js'
import { createRequestHandler } from '../../src/http/request-handler.service.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  authenticatedContext,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
} from '../fixtures/freight-region-http.fixture.js'

const PATH = '/client/me/delivery-routes'
const TRACK_PERMISSIONS: CompanyContext['permissions'] = new Set(['deliveries.track'] as const)

function row(
  overrides: Partial<ContractorRouteRow> & { readonly stopId: string },
): ContractorRouteRow {
  return {
    accessKey: `35${overrides.stopId.padEnd(42, '0')}`,
    isDelivered: false,
    isReturned: false,
    latitude: '-21.2000000',
    longitude: '-47.8000000',
    sequence: 1n,
    tripId: 'trip-a',
    trailerVehicleId: null,
    vehicleType: 'van',
    ...overrides,
  }
}

describe('a ordem relativa da rota (spec 354 RF-B4)', () => {
  test('a numeração é 1..n pela ordem relativa, nunca pela posição real no roteiro', () => {
    const routes = buildContractorDeliveryRoutes([
      row({ sequence: 9n, stopId: 'c' }),
      row({ sequence: 2n, stopId: 'a' }),
      row({ sequence: 5n, stopId: 'b' }),
    ])

    expect(routes).toHaveLength(1)
    expect(routes[0]?.stops.map((stop) => stop.order)).toEqual([1, 2, 3])
    expect(routes[0]?.stops.map((stop) => stop.accessKeys[0]?.slice(2, 3))).toEqual(['a', 'b', 'c'])
    expect(JSON.stringify(routes)).not.toMatch(/sequence|stopId|tripId/u)
  })

  test('a lacuna deixada por parada de outro contratante não aparece: 2, 5 e 9 viram 1, 2 e 3', () => {
    const own = buildContractorDeliveryRoutes([
      row({ sequence: 2n, stopId: 'a' }),
      row({ sequence: 9n, stopId: 'c' }),
    ])
    const withNeighborBetween = buildContractorDeliveryRoutes([
      row({ sequence: 2n, stopId: 'a' }),
      row({ sequence: 9n, stopId: 'c' }),
    ])

    expect(own[0]?.stops.map((stop) => stop.order)).toEqual([1, 2])
    expect(withNeighborBetween).toEqual(own)
  })

  test('entregue mantém o número, a próxima aberta é a destacada e devolvida não é a próxima', () => {
    const [route] = buildContractorDeliveryRoutes([
      row({ isDelivered: true, sequence: 1n, stopId: 'a' }),
      row({ isReturned: true, sequence: 2n, stopId: 'b' }),
      row({ sequence: 3n, stopId: 'c' }),
      row({ sequence: 4n, stopId: 'd' }),
    ])

    expect(route?.stops.map((stop) => [stop.order, stop.state, stop.isNext])).toEqual([
      [1, 'delivered', false],
      [2, 'returned', false],
      [3, 'open', true],
      [4, 'open', false],
    ])
  })

  test('parada com notas entregues e abertas continua aberta; sem aberta, nenhuma é a próxima', () => {
    const [mixed] = buildContractorDeliveryRoutes([
      row({ accessKey: `35${'1'.repeat(42)}`, isDelivered: true, stopId: 'a' }),
      row({ accessKey: `35${'2'.repeat(42)}`, stopId: 'a' }),
    ])
    const [done] = buildContractorDeliveryRoutes([row({ isDelivered: true, stopId: 'a' })])

    expect(mixed?.stops[0]).toMatchObject({ isNext: true, state: 'open' })
    expect(mixed?.stops[0]?.accessKeys).toHaveLength(2)
    expect(done?.stops.some((stop) => stop.isNext)).toBe(false)
  })

  test('cada viagem é uma rota, com a categoria do veículo e carreta valendo como carreta', () => {
    const routes = buildContractorDeliveryRoutes([
      row({ stopId: 'a', tripId: 'trip-a', vehicleType: 'van' }),
      row({
        stopId: 'b',
        trailerVehicleId: 'trailer',
        tripId: 'trip-b',
        vehicleType: 'tractor_unit',
      }),
    ])

    expect(routes.map((route) => route.vehicleCategory)).toEqual(['van', 'semitrailer'])
  })
})

function createFixture(result: unknown = []) {
  const calls: unknown[] = []
  const handle = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(TRACK_PERMISSIONS),
      routes: createContractorDeliveryRouteRoutes({
        readDeliveryRoutes: {
          async execute(input) {
            calls.push(structuredClone(input))
            return result as readonly ContractorDeliveryRoute[]
          },
        },
      }),
    }),
  })

  return { calls, handle: (request: Request) => handle(request, { timeout() {} }) }
}

const ROUTE: ContractorDeliveryRoute = {
  stops: [
    {
      accessKeys: [`35${'1'.repeat(42)}`],
      isNext: true,
      latitude: '-21.2000000',
      longitude: '-47.8000000',
      order: 1,
      state: 'open',
    },
  ],
  vehicleCategory: 'van',
}

describe('a rota GET /client/me/delivery-routes (spec 354 RF-B4)', () => {
  test('devolve o payload fechado, sem cache e sem nenhum campo de posição real ou de id', async () => {
    const fixture = createFixture([ROUTE])

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `${PATH}?tripId=abc&sequence=3` }),
    )
    const body = (await response.json()) as { data: readonly Record<string, unknown>[] }

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(Object.keys(body.data[0] ?? {}).sort()).toEqual(['stops', 'vehicleCategory'])
    const stop = (body.data[0]?.stops as readonly Record<string, unknown>[])[0] ?? {}
    expect(Object.keys(stop).sort()).toEqual([
      'accessKeys',
      'isNext',
      'latitude',
      'longitude',
      'order',
      'state',
    ])
    expect(Object.keys(fixture.calls[0] as Record<string, unknown>)).toEqual(['context'])
  })

  test('sem deliveries.track é 403', async () => {
    const calls: unknown[] = []
    const handle = createRequestHandler({
      createCorrelationId: () => CORRELATION_ID,
      frontendOrigins: [FRONTEND_ORIGIN],
      logger: { error() {}, info() {}, warn() {} },
      requestTimeoutSeconds: 10,
      router: createTestRouter({
        context: authenticatedContext(new Set(['invoices.read'] as const)),
        routes: createContractorDeliveryRouteRoutes({
          readDeliveryRoutes: {
            async execute(input) {
              calls.push(input)
              return []
            },
          },
        }),
      }),
    })

    const response = await handle(jsonRequest({ method: 'GET', path: PATH }), { timeout() {} })

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  test('posição real, id de parada ou placa excedentes no resultado não saem: 500 sem o conteúdo', async () => {
    const withSequence = createFixture([{ ...ROUTE, stops: [{ ...ROUTE.stops[0], sequence: 7 }] }])
    const withPlate = createFixture([{ ...ROUTE, plate: 'ABC1D23' }])

    const first = await withSequence.handle(jsonRequest({ method: 'GET', path: PATH }))
    const second = await withPlate.handle(jsonRequest({ method: 'GET', path: PATH }))

    expect([first.status, second.status]).toEqual([500, 500])
    expect(await second.text()).not.toContain('ABC1D23')
  })

  test('o recorte vem de resolveScope e a consulta recebe o vínculo, nunca documento do cliente', async () => {
    const received: unknown[] = []
    const repository = {
      listDeliveryRoutes: async (input: unknown) => {
        received.push(input)
        return []
      },
      resolveScope: async () =>
        resolveContractorScope([{ contractorId: 'c1', taxId: '12345678901' }]),
    } as unknown as ContractorPortalRepositoryPort
    const useCase = createReadContractorDeliveryRoutesUseCase({ repository })

    await useCase({ context: { companyId: 'company-a', userId: 'u' } as unknown as CompanyContext })

    expect(Object.keys(received[0] as Record<string, unknown>).sort()).toEqual(['context', 'scope'])
  })

  test('a consulta cobre empresa em toda junção, o recorte do contratante e só viagens em rota', () => {
    const query = readFileSync(
      new URL(
        '../../src/contractor-portal/infrastructure/contractor-delivery-route.query.ts',
        import.meta.url,
      ),
      'utf8',
    )

    expect(query).toContain('inArray(nfeParticipants.taxId, [...input.scope.taxIds])')
    expect(query).toContain('inArray(nfeParticipants.role, [...CONTRACTOR_ROLES])')
    expect(query).toContain('eq(nfeDocuments.companyId, input.companyId)')
    expect(query).toContain("'dispatched', 'in_transit'")
    expect(query).not.toMatch(/fleetVehicles\.(plate|renavam)/u)
  })
})
