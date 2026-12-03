/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7/T6.8: `GET /client/me/delivery-breakdowns/occurrence-stages` — período com as
 * regras da 353, payload fechado (campo excedente vira 500 sem o conteúdo), sem documento na resposta e o recorte
 * vindo só do vínculo.
 */
import { describe, expect, test } from 'bun:test'

import type { ContractorOccurrenceStages } from '../../src/contractor-portal/application/contractor-delivery-timing.types.js'
import type { ContractorPortalRepositoryPort } from '../../src/contractor-portal/application/contractor-portal.types.js'
import { createReadContractorOccurrenceStagesUseCase } from '../../src/contractor-portal/application/read-contractor-delivery-timing.use-case.js'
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

const STAGES: ContractorOccurrenceStages = {
  rows: [{ averageMinutes: 2175, samples: 2, stage: 'resolution', typeName: 'Avaria' }],
}

function createFixture(options: {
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

describe('a rota de etapas da ocorrência (spec 354 T6.7)', () => {
  test('devolve o payload fechado, sem cache e sem documento, só com o período como entrada', async () => {
    const fixture = createFixture({})

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `${STAGES_PATH}?from=2026-11-01&to=2026-11-30&taxId=1` }),
    )
    const body = (await response.json()) as { data: Record<string, unknown> }

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(Object.keys(body.data)).toEqual(['rows'])
    const forbidden = ['taxId', 'cnpj', 'document', 'key', 'contractorId', 'companyId', 'plate']
    expect(collectKeys(body).filter((key) => forbidden.includes(key))).toEqual([])
    expect(Object.keys(fixture.calls[0] as Record<string, unknown>).sort()).toEqual([
      'context',
      'period',
    ])
  })

  test('o período segue as regras da 353: pedido inválido é 400 e nada é lido', async () => {
    const fixture = createFixture({})

    const invalid = await Promise.all(
      [
        `${STAGES_PATH}?from=2026-11-30&to=2026-11-01`,
        `${STAGES_PATH}?from=2025-01-01&to=2026-11-30`,
      ].map((url) => fixture.handle(jsonRequest({ method: 'GET', path: url }))),
    )

    expect(invalid.map((response) => response.status)).toEqual([400, 400])
    expect(fixture.calls).toEqual([])
  })

  test('sem deliveries.track é 403 e nada é lido', async () => {
    const fixture = createFixture({ permissions: new Set(['invoices.read'] as const) })

    const response = await fixture.handle(jsonRequest({ method: 'GET', path: STAGES_PATH }))

    expect(response.status).toBe(403)
    expect(fixture.calls).toEqual([])
  })

  test('campo excedente ou minutos fracionados no resultado não saem: 500 sem o conteúdo', async () => {
    const withExtra = createFixture({
      stages: { rows: [{ ...STAGES.rows[0], taxId: '11111111000191' }] },
    })
    const withFraction = createFixture({
      stages: { rows: [{ ...STAGES.rows[0], averageMinutes: 12.5 }] },
    })

    const first = await withExtra.handle(jsonRequest({ method: 'GET', path: STAGES_PATH }))
    const second = await withFraction.handle(jsonRequest({ method: 'GET', path: STAGES_PATH }))

    expect([first.status, second.status]).toEqual([500, 500])
    expect(await first.text()).not.toContain('11111111000191')
  })

  test('o recorte vem de resolveScope: o caso de uso passa o vínculo, nunca documento do cliente', async () => {
    const received: unknown[] = []
    const repository = {
      resolveScope: async () =>
        resolveContractorScope([{ contractorId: 'c1', taxId: '12345678901' }]),
      summarizeOccurrenceStages: async (input: unknown) => {
        received.push(input)
        return STAGES
      },
    } as unknown as ContractorPortalRepositoryPort
    const period = {
      from: new Date('2026-11-01T03:00:00Z'),
      until: new Date('2026-12-01T03:00:00Z'),
    }
    const context = { companyId: 'company-1' } as unknown as CompanyContext

    await createReadContractorOccurrenceStagesUseCase({ repository })({ context, period })

    expect(received).toEqual([
      { context, period, scope: { contractorIds: ['c1'], taxIds: ['12345678901'] } },
    ])
  })
})
