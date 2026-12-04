/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T2.2: `GET /client/me/delivery-breakdowns` — período com as regras da 353, payload fechado, campos
 * proibidos fora da resposta e o recorte vindo só do vínculo.
 */
import { describe, expect, test } from 'bun:test'

import { createReadContractorDeliveryBreakdownsUseCase } from '../../src/contractor-portal/application/read-contractor-delivery-breakdowns.use-case.js'
import type { ContractorDeliveryBreakdowns } from '../../src/contractor-portal/application/contractor-delivery-breakdown.types.js'
import type { ContractorPortalRepositoryPort } from '../../src/contractor-portal/application/contractor-portal.types.js'
import { resolveContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import { createContractorDeliveryBreakdownRoutes } from '../../src/contractor-portal/presentation/contractor-delivery-breakdown.routes.js'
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
const PATH = '/client/me/delivery-breakdowns'

const ON_TIME_ROW = {
  delivered: 3,
  label: 'Ribeirão Preto/SP',
  onTime: 1,
  onTimePercent: 50,
  withEstimate: 2,
}
const SERIES = {
  previousTotal: '400.00',
  rows: [{ bucket: '2026-11', previousValue: '400.00', value: '1800.75' }],
  total: '1800.75',
  variationPercent: 350.2,
}

const BREAKDOWNS: ContractorDeliveryBreakdowns = {
  deliveryHoursByCity: {
    others: null,
    rows: [
      {
        delivered: 3,
        arrivedToDeliveredHours: 2,
        arrivedToDeliveredSamples: 2,
        issuedToDeliveredHours: 88,
        issuedToDeliveredSamples: 2,
        label: 'Ribeirão Preto/SP',
        loadedToArrivedHours: 4,
        loadedToArrivedSamples: 2,
        loadedToDeliveredHours: null,
        loadedToDeliveredSamples: 0,
      },
    ],
  },
  onTimeByCity: { others: null, rows: [ON_TIME_ROW] },
  onTimeByRecipient: { others: null, rows: [{ ...ON_TIME_ROW, label: 'Mercado Aurora' }] },
  period: { from: '2026-11-01T03:00:00.000Z', until: '2026-12-01T03:00:00.000Z' },
  previousPeriod: { from: '2026-10-02T03:00:00.000Z', until: '2026-11-01T03:00:00.000Z' },
  returnsByReason: { others: null, rows: [{ count: 2, reason: null, value: '250.10' }] },
  returnsByRecipient: { others: null, rows: [{ count: 2, label: 'Loja Lua', value: '250.10' }] },
  stoppedRecipients: {
    inactiveDays: 30,
    rows: [
      {
        daysSinceLastOrder: 92,
        label: 'Casa Velha',
        lastOrderAt: '2026-09-01T06:00:00.000Z',
        orders: 1,
      },
    ],
    total: 1,
  },
  topRecipients: [{ delivered: 2, label: 'Mercado Aurora', value: '1500.75' }],
  valueByMonth: SERIES,
  valueByWeek: SERIES,
}

function createFixture(options: {
  readonly permissions?: CompanyContext['permissions']
  readonly result?: unknown
}) {
  const calls: unknown[] = []
  const handle = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(options.permissions ?? TRACK_PERMISSIONS),
      routes: createContractorDeliveryBreakdownRoutes({
        readDeliveryBreakdowns: {
          async execute(input) {
            calls.push(structuredClone(input))
            return (options.result ?? BREAKDOWNS) as ContractorDeliveryBreakdowns
          },
        },
      }),
    }),
  })

  return { calls, handle: (request: Request) => handle(request, { timeout() {} }) }
}

function collectKeys(value: unknown): readonly string[] {
  if (Array.isArray(value)) return value.flatMap(collectKeys)
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, nested]) => [key, ...collectKeys(nested)])
}

describe('a rota de recortes do relatório (spec 354 T2.2)', () => {
  test('devolve o payload fechado, sem cache e sem campo de documento', async () => {
    const fixture = createFixture({})

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `${PATH}?from=2026-11-01&to=2026-11-30&taxId=123` }),
    )
    const body = (await response.json()) as { data: Record<string, unknown> }

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(Object.keys(body.data).sort()).toEqual([
      'deliveryHoursByCity',
      'onTimeByCity',
      'onTimeByRecipient',
      'period',
      'previousPeriod',
      'returnsByReason',
      'returnsByRecipient',
      'stoppedRecipients',
      'topRecipients',
      'valueByMonth',
      'valueByWeek',
    ])
    const forbidden = ['taxId', 'cnpj', 'document', 'key', 'contractorId', 'companyId', 'accessKey']
    expect(collectKeys(body).filter((key) => forbidden.includes(key))).toEqual([])
    expect(Object.keys(fixture.calls[0] as Record<string, unknown>).sort()).toEqual([
      'context',
      'period',
    ])
  })

  test('o período segue as regras da 353: fim inclusivo, padrão de 30 dias e pedido inválido é 400', async () => {
    const fixture = createFixture({})

    await fixture.handle(
      jsonRequest({ method: 'GET', path: `${PATH}?from=2026-11-01&to=2026-11-30` }),
    )
    const invalid = await Promise.all(
      [
        `${PATH}?from=2026-11-30&to=2026-11-01`,
        `${PATH}?from=2026-02-30&to=2026-03-01`,
        `${PATH}?from=2025-01-01&to=2026-11-30`,
        `${PATH}?from=abc`,
      ].map((path) => fixture.handle(jsonRequest({ method: 'GET', path }))),
    )

    expect(fixture.calls).toHaveLength(1)
    expect(
      (fixture.calls[0] as { period: { from: Date; until: Date } }).period.until.toISOString(),
    ).toBe('2026-12-01T03:00:00.000Z')
    expect(invalid.map((response) => response.status)).toEqual([400, 400, 400, 400])
  })

  test('sem deliveries.track é 403 e nada é lido', async () => {
    const fixture = createFixture({ permissions: new Set(['invoices.read'] as const) })

    const response = await fixture.handle(jsonRequest({ method: 'GET', path: PATH }))

    expect(response.status).toBe(403)
    expect(fixture.calls).toEqual([])
  })

  test('campo excedente ou valor como número no resultado não sai: a resposta é 500 sem o conteúdo', async () => {
    const withExtra = createFixture({
      result: {
        ...BREAKDOWNS,
        topRecipients: [{ ...BREAKDOWNS.topRecipients[0], taxId: '11111111000191' }],
      },
    })
    const withNumber = createFixture({
      result: { ...BREAKDOWNS, valueByMonth: { ...SERIES, total: 1800.75 } },
    })

    const first = await withExtra.handle(jsonRequest({ method: 'GET', path: PATH }))
    const second = await withNumber.handle(jsonRequest({ method: 'GET', path: PATH }))

    expect([first.status, second.status]).toEqual([500, 500])
    expect(await first.text()).not.toContain('11111111000191')
  })

  test('o recorte vem de resolveScope e a consulta recebe o vínculo, nunca documento do cliente', async () => {
    const received: unknown[] = []
    const repository = {
      resolveScope: async () =>
        resolveContractorScope([{ contractorId: 'c1', taxId: '12345678901' }]),
      summarizeBreakdowns: async (input: unknown) => {
        received.push(input)
        return BREAKDOWNS
      },
    } as unknown as ContractorPortalRepositoryPort
    const useCase = createReadContractorDeliveryBreakdownsUseCase({
      clock: () => new Date('2026-12-02T12:00:00.000Z'),
      repository,
      settings: {
        find: async () => ({
          assistantEnabled: false,
          coverageCitiesEnabled: false,
          inactiveRecipientDays: 45,
          recommendationsEnabled: false,
          updatedAt: null,
        }),
        save: async () => {
          throw new Error('the report never saves settings')
        },
      },
    })
    const period = {
      from: new Date('2026-11-01T03:00:00Z'),
      until: new Date('2026-12-01T03:00:00Z'),
    }
    const context = { companyId: 'company-1' } as unknown as CompanyContext

    await useCase({ context, period })

    expect(received).toEqual([
      {
        context,
        inactiveDays: 45,
        now: new Date('2026-12-02T12:00:00.000Z'),
        period,
        scope: { contractorIds: ['c1'], taxIds: ['12345678901'] },
      },
    ])
  })
})
