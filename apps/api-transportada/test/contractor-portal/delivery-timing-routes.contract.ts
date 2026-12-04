/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7/T6.8: `GET /client/me/delivery-breakdowns/occurrence-stages` e `.../recipient-dwell` — período com as
 * regras da 353, payload fechado (campo excedente vira 500 sem o conteúdo), sem documento na resposta e o recorte
 * vindo só do vínculo.
 */
import { describe, expect, test } from 'bun:test'

import { PgDialect } from 'drizzle-orm/pg-core'

import {
  DELIVERED_TO_DRIVER_AT,
  FIRST_CONTRACTOR_REPLY_AT,
} from '../../src/contractor-portal/infrastructure/contractor-occurrence-stamps.support.js'
import type {
  ContractorOccurrenceStages,
  ContractorRecipientDwell,
} from '../../src/contractor-portal/application/contractor-delivery-timing.types.js'
import type { ContractorPortalRepositoryPort } from '../../src/contractor-portal/application/contractor-portal.types.js'
import {
  createReadContractorOccurrenceStagesUseCase,
  createReadContractorRecipientDwellUseCase,
} from '../../src/contractor-portal/application/read-contractor-delivery-timing.use-case.js'
import { resolveContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import { createContractorDeliveryTimingRoutes } from '../../src/contractor-portal/presentation/contractor-delivery-timing.routes.js'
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
const STAGES_PATH = '/client/me/delivery-breakdowns/occurrence-stages'
const DWELL_PATH = '/client/me/delivery-breakdowns/recipient-dwell'

const STAGES: ContractorOccurrenceStages = {
  overall: {
    openAverageAgeMinutes: 90,
    contractorSentCount: 3,
    openCount: 2,
    stages: [
      { averageMinutes: 12, samples: 3, stage: 'firstResponse' },
      { averageMinutes: null, samples: 0, stage: 'deliveredToDriver' },
      { averageMinutes: null, samples: 0, stage: 'decision' },
      { averageMinutes: 2175, samples: 2, stage: 'resolution' },
    ],
  },
  types: [
    {
      hasCase: true,
      openAverageAgeMinutes: 90,
      contractorSentCount: 3,
      openCount: 2,
      stages: [
        { averageMinutes: null, samples: 0, stage: 'firstResponse' },
        { averageMinutes: null, samples: 0, stage: 'deliveredToDriver' },
        { averageMinutes: null, samples: 0, stage: 'decision' },
        { averageMinutes: 2175, samples: 2, stage: 'resolution' },
      ],
      typeName: 'Avaria',
    },
  ],
}
const DWELL: ContractorRecipientDwell = {
  recipientTotal: 1,
  recordedTogether: 3,
  rows: [
    {
      averageMinutes: 75,
      deliveries: 2,
      label: 'Mercado Aurora',
      medianMinutes: 75,
      overOneHour: 1,
    },
  ],
}

function createFixture(options: {
  readonly dwell?: unknown
  readonly permissions?: CompanyContext['permissions']
  readonly stages?: unknown
}) {
  const calls: unknown[] = []
  const handle = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(options.permissions ?? TRACK_PERMISSIONS),
      routes: createContractorDeliveryTimingRoutes({
        readOccurrenceStages: {
          async execute(input) {
            calls.push(structuredClone(input))
            return (options.stages ?? STAGES) as ContractorOccurrenceStages
          },
        },
        readRecipientDwell: {
          async execute(input) {
            calls.push(structuredClone(input))
            return (options.dwell ?? DWELL) as ContractorRecipientDwell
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

describe('as rotas de tempo do relatório (spec 354 T6.7/T6.8)', () => {
  test('devolvem o payload fechado, sem cache e sem documento, só com o período como entrada', async () => {
    const fixture = createFixture({})

    const stages = await fixture.handle(
      jsonRequest({ method: 'GET', path: `${STAGES_PATH}?from=2026-11-01&to=2026-11-30&taxId=1` }),
    )
    const dwell = await fixture.handle(
      jsonRequest({ method: 'GET', path: `${DWELL_PATH}?from=2026-11-01&to=2026-11-30` }),
    )
    const stagesBody = (await stages.json()) as { data: Record<string, unknown> }
    const dwellBody = (await dwell.json()) as { data: Record<string, unknown> }

    expect([stages.status, dwell.status]).toEqual([200, 200])
    expect(stages.headers.get('cache-control')).toBe('no-store')
    expect(Object.keys(stagesBody.data)).toEqual(['overall', 'types'])
    expect(Object.keys(dwellBody.data).sort()).toEqual([
      'recipientTotal',
      'recordedTogether',
      'rows',
    ])
    const forbidden = ['taxId', 'cnpj', 'document', 'key', 'contractorId', 'companyId', 'plate']
    expect(collectKeys([stagesBody, dwellBody]).filter((key) => forbidden.includes(key))).toEqual(
      [],
    )
    for (const call of fixture.calls) {
      expect(Object.keys(call as Record<string, unknown>).sort()).toEqual(['context', 'period'])
    }
  })

  test('o período segue as regras da 353: pedido inválido é 400 e nada é lido', async () => {
    const fixture = createFixture({})

    const invalid = await Promise.all(
      [STAGES_PATH, DWELL_PATH].flatMap((path) =>
        [`${path}?from=2026-11-30&to=2026-11-01`, `${path}?from=2025-01-01&to=2026-11-30`].map(
          (url) => fixture.handle(jsonRequest({ method: 'GET', path: url })),
        ),
      ),
    )

    expect(invalid.map((response) => response.status)).toEqual([400, 400, 400, 400])
    expect(fixture.calls).toEqual([])
  })

  test('sem deliveries.track é 403 e nada é lido', async () => {
    const fixture = createFixture({ permissions: new Set(['invoices.read'] as const) })

    const responses = await Promise.all(
      [STAGES_PATH, DWELL_PATH].map((path) => fixture.handle(jsonRequest({ method: 'GET', path }))),
    )

    expect(responses.map((response) => response.status)).toEqual([403, 403])
    expect(fixture.calls).toEqual([])
  })

  test('campo excedente ou minutos fracionados no resultado não saem: 500 sem o conteúdo', async () => {
    const withExtra = createFixture({
      dwell: { ...DWELL, rows: [{ ...DWELL.rows[0], taxId: '11111111000191' }] },
    })
    const withFraction = createFixture({
      stages: { types: [{ ...STAGES.types[0], openAverageAgeMinutes: 12.5 }] },
    })

    const first = await withExtra.handle(jsonRequest({ method: 'GET', path: DWELL_PATH }))
    const second = await withFraction.handle(jsonRequest({ method: 'GET', path: STAGES_PATH }))

    expect([first.status, second.status]).toEqual([500, 500])
    expect(await first.text()).not.toContain('11111111000191')
  })

  test('o tipo sempre traz as três etapas, com nulo na sem amostra, e a idade das abertas', async () => {
    const fixture = createFixture({})
    const incomplete = createFixture({
      stages: { types: [{ ...STAGES.types[0], stages: STAGES.types[0]?.stages.slice(0, 2) }] },
    })

    const ok = await fixture.handle(jsonRequest({ method: 'GET', path: STAGES_PATH }))
    const missing = await incomplete.handle(jsonRequest({ method: 'GET', path: STAGES_PATH }))
    const body = (await ok.json()) as { data: { types: (typeof STAGES.types)[number][] } }

    expect(body.data.types[0]?.stages).toEqual([
      { averageMinutes: null, samples: 0, stage: 'firstResponse' },
      { averageMinutes: null, samples: 0, stage: 'deliveredToDriver' },
      { averageMinutes: null, samples: 0, stage: 'decision' },
      { averageMinutes: 2175, samples: 2, stage: 'resolution' },
    ])
    expect([body.data.types[0]?.openCount, body.data.types[0]?.openAverageAgeMinutes]).toEqual([
      2, 90,
    ])
    expect(missing.status).toBe(500)
  })

  test('o recorte vem de resolveScope: os casos de uso passam o vínculo, nunca documento do cliente', async () => {
    const received: unknown[] = []
    const repository = {
      resolveScope: async () =>
        resolveContractorScope([{ contractorId: 'c1', taxId: '12345678901' }]),
      summarizeOccurrenceStages: async (input: unknown) => {
        received.push(input)
        return STAGES
      },
      summarizeRecipientDwell: async (input: unknown) => {
        received.push(input)
        return DWELL
      },
    } as unknown as ContractorPortalRepositoryPort
    const period = {
      from: new Date('2026-11-01T03:00:00Z'),
      until: new Date('2026-12-01T03:00:00Z'),
    }
    const context = { companyId: 'company-1' } as unknown as CompanyContext

    await createReadContractorOccurrenceStagesUseCase({ repository })({ context, period })
    await createReadContractorRecipientDwellUseCase({ repository })({ context, period })

    const scope = { contractorIds: ['c1'], taxIds: ['12345678901'] }
    expect(received).toEqual([
      { context, period, scope },
      { context, period, scope },
    ])
  })
})

describe('carimbos das etapas do fluxo real (04/12/2026)', () => {
  const text = (value: Parameters<PgDialect['sqlToQuery']>[0]) =>
    new PgDialect().sqlToQuery(value).sql

  test('"entregue ao motorista" é só o `resolved` causado por retorno da contratante, não o do escritório', () => {
    const sqlText = text(DELIVERED_TO_DRIVER_AT)

    expect(sqlText).toContain("r.kind = 'resolved'")
    expect(sqlText).toContain('r.contractor_reply_id is not null')
    expect(sqlText).toContain('min(r.created_at)')
  })

  test('"contratante respondeu" é a primeira mensagem de ENTRADA da conversa da contratante', () => {
    const sqlText = text(FIRST_CONTRACTOR_REPLY_AT)

    expect(sqlText).toContain("m.direction = 'inbound'")
    expect(sqlText).not.toContain("'outbound'")
    expect(sqlText).toContain('c.participant = $')
  })
})
