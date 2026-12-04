/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { createRequestHandler } from '../../src/http/request-handler.service.js'
import type { ContractorDelivery } from '../../src/contractor-portal/application/contractor-portal.types.js'
import type { TripStopSchedule } from '../../src/delivery-clients/application/trip-stop-schedule.use-case.js'
import { createContractorDeliveryRoutes } from '../../src/contractor-portal/presentation/contractor-delivery.routes.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  authenticatedContext,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
} from '../fixtures/freight-region-http.fixture.js'

const TRACK_PERMISSIONS: CompanyContext['permissions'] = new Set(['deliveries.track'] as const)

const DELIVERY: ContractorDelivery = {
  accessKey: `3526${'1'.repeat(40)}`,
  arrivalToDeliveryMinutes: null,
  arrivedAt: null,
  separatedAt: null,
  deliveredAt: null,
  destinationCity: 'Ribeirão Preto',
  destinationState: 'SP',
  documentId: '00000000-0000-4000-8000-000000000901',
  estimatedArrivalAt: '2026-08-28T13:00:00.000Z',
  issuedAt: '2026-08-27T09:00:00.000Z',
  number: '900001',
  recipientName: 'Loja Exemplo',
  returnReason: null,
  separationStatus: 'loaded',
  series: '1',
  tripStatus: 'dispatched',
  vehicleCategory: 'van',
  destinationPoint: null,
  lastEvent: null,
  loadedAt: null,
  totalValue: '1530.40',
}

const SUMMARY = {
  delivered: 3,
  inTransit: 2,
  late: 1,
  occurrencesByType: [
    {
      averageResolutionHours: 5.5,
      resolved: 1,
      total: 3,
      totalValue: '1500.00',
      typeName: 'Avaria',
    },
  ],
  openOccurrences: 4,
  period: { from: '2026-11-02T12:00:00.000Z', until: '2026-12-02T12:00:00.000Z' },
  returned: 0,
  times: {
    daily: [{ day: '2026-12-01', delivered: 3 }],
    forecast: { completesBy: null, open: 102, overdue: 0, remainingHours: null, withForecast: 0 },
    onTime: 0,
    stages: {
      issuedToDelivered: { hours: 30.5, samples: 3 },
      issuedToSeparated: { hours: 4, samples: 3 },
      arrivedToDelivered: { hours: 3, samples: 3 },
      loadedToArrived: { hours: 2, samples: 3 },
      loadedToDelivered: { hours: 6.2, samples: 3 },
      separatedToLoaded: { hours: 12, samples: 3 },
    },
    value: { delivered: '100.00', inTransit: '50.00', total: '200.00' },
    withEstimate: 0,
  },
  total: 5420,
  waiting: 100,
}

const PING = {
  latitude: '-21.1767000',
  longitude: '-47.8208000',
  recordedAt: '2026-08-28T11:30:00.000Z',
}

const SCHEDULE: TripStopSchedule = {
  divergedAt: null,
  id: '00000000-0000-4000-8000-000000000902',
  notes: 'Doca 3',
  protocol: 'AG-99',
  scheduledAt: '2026-08-28T13:00:00.000Z',
  status: 'confirmed',
  stopId: '00000000-0000-4000-8000-000000000903',
}

function createFixture(
  permissions?: CompanyContext['permissions'],
  depotPoint: { latitude: number; longitude: number } | null = null,
) {
  const calls: unknown[] = []
  const summaryCalls: unknown[] = []
  const locationCalls: unknown[] = []
  const scheduleCalls: unknown[] = []

  const handleRequest = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(permissions ?? TRACK_PERMISSIONS),
      routes: createContractorDeliveryRoutes({
        readDepotPoint: { execute: async () => depotPoint },
        listDeliveries: {
          async execute(input) {
            calls.push(structuredClone(input))
            return { deliveries: [DELIVERY], nextCursor: null }
          },
        },
        readDeliverySummary: {
          async execute(input) {
            summaryCalls.push(structuredClone(input))
            return SUMMARY
          },
        },
        readDeliveryEvents: {
          async execute() {
            return { crew: null, destination: null, events: [] }
          },
        },
        readDeliveryLocation: {
          async execute(input) {
            locationCalls.push(structuredClone(input))
            return PING
          },
        },
        scheduleDelivery: {
          async execute(input) {
            scheduleCalls.push(structuredClone(input))
            return SCHEDULE
          },
        },
      }),
    }),
  })

  return {
    calls,
    summaryCalls,
    locationCalls,
    handle: (request: Request) => handleRequest(request, { timeout() {} }),
    scheduleCalls,
  }
}

describe('a rota de entregas do contratante (spec 063 T005)', () => {
  /**
   * O payload é lista fechada. Este teste compara **as chaves por extenso** de propósito: campo novo
   * no tipo interno não vaza para o portal sem alguém decidir, por escrito, que ele pode sair.
   */
  test('publica o payload mínimo, e nada além dele', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/deliveries' }),
    )

    expect(response.status).toBe(200)
    const body = (await response.json()) as { data: readonly Record<string, unknown>[] }
    expect(Object.keys(body.data[0] ?? {}).sort()).toEqual([
      'accessKey',
      'arrivalToDeliveryMinutes',
      'arrivedAt',
      'deliveredAt',
      'destinationCity',
      'destinationPoint',
      'destinationState',
      'estimatedArrivalAt',
      'issuedAt',
      'lastEvent',
      'loadedAt',
      'number',
      'recipientName',
      'returnReason',
      'separatedAt',
      'separationStatus',
      'series',
      'totalValue',
      'tripStatus',
      'vehicleCategory',
    ])
  })

  /** Spec 340 D4: o marco é tipo e hora, a coordenada é da parada — nada de motorista, placa ou valor. */
  test('publica os marcos da entrega como lista fechada', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `/client/me/deliveries/${DELIVERY.accessKey}/events` }),
    )

    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      data: { crew: unknown; destination: unknown; events: readonly Record<string, unknown>[] }
    }
    // Decisão do dono (03/12/2026): o cliente vê quem leva a nota — motorista principal e placa.
    expect(Object.keys(body.data).sort()).toEqual(['crew', 'destination', 'events'])
    for (const event of body.data.events) {
      expect(Object.keys(event).sort()).toEqual(['kind', 'occurredAt'])
    }
  })

  /** Um UUID nosso na mão do cliente é identificador para tentar em outra rota. */
  test('não devolve id interno de nota, de viagem nem de vínculo', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/deliveries' }),
    )
    const payload = await response.text()

    expect(payload).not.toContain(DELIVERY.documentId)
    expect(payload).not.toContain('documentId')
    expect(payload).not.toContain('tripId')
  })

  /** ADR-0050 §4: a rota não recebe id de nada — o servidor resolve pela conta. */
  test('ignora o que vier na query, e não repassa nada além do contexto', async () => {
    const fixture = createFixture()

    await fixture.handle(
      jsonRequest({
        method: 'GET',
        path: '/client/me/deliveries?taxId=12345678000190&contractorId=x',
      }),
    )

    expect(fixture.calls).toHaveLength(1)
    expect(Object.keys(fixture.calls[0] as Record<string, unknown>).sort()).toEqual([
      'after',
      'context',
      'period',
      'search',
      'status',
    ])
    const call = fixture.calls[0] as { search: unknown; status: unknown }
    expect(call.search).toBeUndefined()
    expect(call.status).toBeUndefined()
  })

  test('situação e busca vão ao servidor; situação desconhecida é 400', async () => {
    const fixture = createFixture()

    await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/deliveries?status=returned&q=%20Loja%20' }),
    )
    const bad = await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/deliveries?status=anything' }),
    )

    expect(fixture.calls[0]).toMatchObject({ search: 'Loja', status: 'returned' })
    expect(bad.status).toBe(400)
  })

  /** Quem trabalha na transportadora não tem `deliveries.track`, e a rota é dela que se defende. */
  test('exige deliveries.track, e invoices.read não basta', async () => {
    const fixture = createFixture(new Set(['invoices.read', 'fleet.read'] as const))

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/deliveries' }),
    )

    expect(response.status).toBe(403)
    expect(fixture.calls).toEqual([])
  })

  /** A rota é anônima em nada: sem sessão não há conta, e sem conta não há recorte. */
  test('não é rota anônima', async () => {
    const routes = createContractorDeliveryRoutes({
      readDepotPoint: { execute: async () => null },
      listDeliveries: {
        async execute() {
          return { deliveries: [], nextCursor: null }
        },
      },
      readDeliverySummary: {
        async execute() {
          throw new Error('not used')
        },
      },
      readDeliveryEvents: {
        async execute() {
          return { crew: null, destination: null, events: [] }
        },
      },
      readDeliveryLocation: {
        async execute() {
          return PING
        },
      },
      scheduleDelivery: {
        async execute() {
          return SCHEDULE
        },
      },
    })

    expect(routes[0]?.policy).toEqual({ permission: 'deliveries.track', scope: 'company' })
  })

  /**
   * ADR-0050 §6: o portal nomeia a nota **pela chave de acesso**, e o servidor descobre a parada —
   * é assim que a rota de agendamento também não recebe id interno nenhum.
   */
  test('agenda pela chave de acesso, canonicalizada', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({
        body: { protocol: 'AG-99', scheduledAt: '2026-08-28T13:00:00.000Z', status: 'confirmed' },
        method: 'POST',
        path: `/client/me/deliveries/${DELIVERY.accessKey.toLowerCase()}/schedule`,
      }),
    )

    expect(response.status).toBe(200)
    expect(fixture.scheduleCalls).toHaveLength(1)
    expect((fixture.scheduleCalls[0] as { accessKey: string }).accessKey).toBe(DELIVERY.accessKey)
    expect((fixture.scheduleCalls[0] as { values: unknown }).values).toEqual({
      notes: '',
      protocol: 'AG-99',
      scheduledAt: '2026-08-28T13:00:00.000Z',
      status: 'confirmed',
    })
  })

  /**
   * `pending` e `requested` são movimentos da transportadora — é ela que pede. Oferecê-los aqui
   * deixaria o portal escrever pendência em nome de quem deveria resolvê-la.
   */
  test('só confirma ou recusa, e recusa chave que não é chave', async () => {
    const fixture = createFixture()

    const requested = await fixture.handle(
      jsonRequest({
        body: { status: 'requested' },
        method: 'POST',
        path: `/client/me/deliveries/${DELIVERY.accessKey}/schedule`,
      }),
    )
    expect(requested.status).toBe(400)

    const invalidKey = await fixture.handle(
      jsonRequest({
        body: { status: 'refused' },
        method: 'POST',
        path: '/client/me/deliveries/123/schedule',
      }),
    )
    expect(invalidKey.status).toBe(400)
    expect(fixture.scheduleCalls).toEqual([])
  })

  /** O agendamento devolvido não carrega id de parada nem de viagem. */
  test('o agendamento devolvido não leva id interno', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({
        body: { scheduledAt: '2026-08-28T13:00:00.000Z', status: 'confirmed' },
        method: 'POST',
        path: `/client/me/deliveries/${DELIVERY.accessKey}/schedule`,
      }),
    )
    const payload = await response.text()

    expect(payload).not.toContain(SCHEDULE.stopId)
    expect(payload).not.toContain(SCHEDULE.id)
    expect(payload).toContain('AG-99')
  })

  /**
   * ADR-0050 §5, terceira guarda: o cliente vê **a carga**, não quem dirige. Coordenada e hora, e
   * mais nada — sem isso o portal seria um rastreador de pessoa disfarçado de rastreador de carga.
   */
  test('a posição sai sem nada que identifique quem dirige', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `/client/me/deliveries/${DELIVERY.accessKey}/location` }),
    )

    expect(response.status).toBe(200)
    const body = (await response.json()) as { data: Record<string, unknown> }
    expect(Object.keys(body.data).sort()).toEqual(['latitude', 'longitude', 'recordedAt'])
  })

  /**
   * Sem rastro é `data: null`, não `404`: a chave é dele e existe — o que não existe é posição agora.
   * Responder ausência faria a tela dizer "nota não encontrada" para uma nota que acabou de listar.
   */
  test('sem rastro devolve data nula, não ausência de nota', async () => {
    const handleRequest = createRequestHandler({
      createCorrelationId: () => CORRELATION_ID,
      frontendOrigins: [FRONTEND_ORIGIN],
      logger: { error() {}, info() {}, warn() {} },
      requestTimeoutSeconds: 10,
      router: createTestRouter({
        context: authenticatedContext(TRACK_PERMISSIONS),
        routes: createContractorDeliveryRoutes({
          readDepotPoint: { execute: async () => null },
          listDeliveries: {
            async execute() {
              return { deliveries: [], nextCursor: null }
            },
          },
          readDeliverySummary: {
            async execute() {
              throw new Error('not used')
            },
          },
          readDeliveryEvents: {
            async execute() {
              return { crew: null, destination: null, events: [] }
            },
          },
          readDeliveryLocation: {
            async execute() {
              return null
            },
          },
          scheduleDelivery: {
            async execute() {
              return SCHEDULE
            },
          },
        }),
      }),
    })

    const response = await handleRequest(
      jsonRequest({ method: 'GET', path: `/client/me/deliveries/${DELIVERY.accessKey}/location` }),
      { timeout() {} },
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: null })
  })
})

describe('período, cursor e resumo do portal (spec 353)', () => {
  const NEXT_PAGE = `/client/me/deliveries`

  test('sem período, o padrão são os últimos 30 dias', async () => {
    const fixture = createFixture()

    await fixture.handle(jsonRequest({ method: 'GET', path: NEXT_PAGE }))

    const { period } = fixture.calls[0] as { period: { from: string; until: string } }
    const days = (Date.parse(period.until) - Date.parse(period.from)) / 86_400_000
    expect(days).toBeCloseTo(30, 5)
  })

  test('from e to viram o dia inteiro de Brasília, com to inclusivo', async () => {
    const fixture = createFixture()

    await fixture.handle(
      jsonRequest({ method: 'GET', path: `${NEXT_PAGE}?from=2026-11-01&to=2026-11-30` }),
    )

    expect(fixture.calls[0]).toMatchObject({
      period: {
        from: new Date('2026-11-01T03:00:00.000Z'),
        until: new Date('2026-12-01T03:00:00.000Z'),
      },
    })
  })

  test.each([
    ['from=2026-02-30'],
    ['from=ontem'],
    ['from=2026-11-10&to=2026-11-01'],
    ['from=2024-01-01&to=2026-01-01'],
    ['cursor=nao-e-cursor'],
  ])('recusa %s com 400, sem consultar', async (query) => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `${NEXT_PAGE}?${query}` }),
    )

    expect(response.status).toBe(400)
    expect(fixture.calls).toEqual([])
  })

  test('a lista devolve a próxima página só como cursor opaco', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(jsonRequest({ method: 'GET', path: NEXT_PAGE }))
    const body = (await response.json()) as { pagination: Record<string, unknown> }

    expect(Object.keys(body.pagination)).toEqual(['nextCursor'])
  })

  test('o resumo é lista fechada, exige deliveries.track e ignora filtro de dono', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/delivery-summary?taxId=12345678000190' }),
    )
    const body = (await response.json()) as { data: Record<string, unknown> }

    expect(response.status).toBe(200)
    expect(Object.keys(body.data).sort()).toEqual([
      'delivered',
      'inTransit',
      'late',
      'occurrencesByType',
      'openOccurrences',
      'period',
      'returned',
      'times',
      'total',
      'waiting',
    ])
    expect(Object.keys(fixture.summaryCalls[0] as Record<string, unknown>).sort()).toEqual([
      'context',
      'period',
    ])

    const denied = createFixture(new Set(['invoices.read'] as const))
    expect(
      (await denied.handle(jsonRequest({ method: 'GET', path: '/client/me/delivery-summary' })))
        .status,
    ).toBe(403)
  })

  test('o barracão sai como ponto, ou nulo quando a empresa não tem coordenada (spec 354 T6.11)', async () => {
    const point = { latitude: -20.5386, longitude: -47.4008 }
    const present = await createFixture(undefined, point).handle(
      jsonRequest({ method: 'GET', path: '/client/me/depot-point' }),
    )
    const absent = await createFixture().handle(
      jsonRequest({ method: 'GET', path: '/client/me/depot-point' }),
    )
    const denied = await createFixture(new Set(['invoices.read'] as const)).handle(
      jsonRequest({ method: 'GET', path: '/client/me/depot-point' }),
    )

    expect(present.status).toBe(200)
    expect(await present.json()).toEqual({
      data: { point: { latitude: '-20.5386', longitude: '-47.4008' } },
    })
    expect(await absent.json()).toEqual({ data: { point: null } })
    expect(denied.status).toBe(403)
  })
})
