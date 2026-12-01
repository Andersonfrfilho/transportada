/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T4b (D21): conversa e tratamento de ocorrência pelo portal só para contratante autorizada.
 * O recorte de conversa é o de consulta filtrado pelos vínculos autorizados; sem nenhum, 403.
 */
import { describe, expect, test } from 'bun:test'

import {
  ContractorConversationNotAuthorizedError,
  ContractorNotBoundError,
} from '../../src/contractor-portal/domain/contractor-portal.error.js'
import {
  canContractorConverse,
  resolveContractorConversationScope,
} from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import { createDecideOccurrenceCaseUseCase } from '../../src/contractor-portal/application/decide-occurrence-case.use-case.js'
import { createContractorPermissionsRoutes } from '../../src/contractor-portal/presentation/contractor-permissions.routes.js'
import { createRequestHandler } from '../../src/http/request-handler.service.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  authenticatedContext,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
  responseApiError,
} from '../fixtures/freight-region-http.fixture.js'

const CONTEXT = {
  companyId: '00000000-0000-4000-8000-000000000001',
  kind: 'company',
  membershipId: '00000000-0000-4000-8000-000000000002',
  permissions: new Set(['deliveries.track', 'occurrences.decide'] as const),
  roles: ['contractor'],
  userId: '00000000-0000-4000-8000-000000000003',
} as const satisfies CompanyContext

describe('o recorte de conversa da contratante (spec 348 T4b, D21)', () => {
  test('só os vínculos autorizados entram no recorte de conversa', () => {
    const scope = resolveContractorConversationScope([
      { contractorId: 'c1', conversationEnabled: true, taxId: '12345678901' },
      { contractorId: 'c2', conversationEnabled: false, taxId: '30290856000160' },
    ])

    expect(scope).toEqual({ contractorIds: ['c1'], taxIds: ['12345678901'] })
  })

  test('com vínculo e nenhum autorizado é 403 CONTRACTOR_CONVERSATION_NOT_AUTHORIZED', () => {
    const run = () =>
      resolveContractorConversationScope([
        { contractorId: 'c1', conversationEnabled: false, taxId: '12345678901' },
      ])

    expect(run).toThrow(ContractorConversationNotAuthorizedError)
    try {
      run()
    } catch (error) {
      expect(error).toMatchObject({ code: 'CONTRACTOR_CONVERSATION_NOT_AUTHORIZED', status: 403 })
    }
  })

  /** Sem vínculo nenhum é a recusa de sempre do portal, antes de falar de conversa. */
  test('sem vínculo continua CONTRACTOR_NOT_BOUND', () => {
    expect(() => resolveContractorConversationScope([])).toThrow(ContractorNotBoundError)
    expect(() => canContractorConverse([])).toThrow(ContractorNotBoundError)
  })

  /** Autorizado com documento em branco não vira recorte: casaria nota de terceiro. */
  test('vínculo autorizado com documento em branco não autoriza', () => {
    expect(() =>
      resolveContractorConversationScope([
        { contractorId: 'c1', conversationEnabled: false, taxId: '12345678901' },
        { contractorId: 'c2', conversationEnabled: true, taxId: '  ' },
      ]),
    ).toThrow(ContractorConversationNotAuthorizedError)
  })

  test('canContractorConverse espelha o recorte para a tela', () => {
    expect(
      canContractorConverse([
        { contractorId: 'c1', conversationEnabled: true, taxId: '12345678901' },
      ]),
    ).toBe(true)
    expect(
      canContractorConverse([
        { contractorId: 'c1', conversationEnabled: false, taxId: '12345678901' },
      ]),
    ).toBe(false)
  })
})

describe('a decisão recusa antes de ler a ocorrência (spec 348 T4b, D21)', () => {
  test('sem autorização, decidir é 403 e nada é lido nem gravado', async () => {
    const reads: unknown[] = []
    const writes: unknown[] = []
    const useCase = createDecideOccurrenceCaseUseCase({
      cases: {
        async transition(input) {
          writes.push(input)
          return { kind: 'changed', status: 'decided' }
        },
      },
      occurrences: {
        async findDetail(input) {
          reads.push(input)
          return null
        },
        async list() {
          return []
        },
      },
      repository: {
        async resolveConversationScope() {
          throw new ContractorConversationNotAuthorizedError()
        },
        async resolveScope() {
          return { contractorIds: ['c1'], taxIds: ['12345678901'] }
        },
      },
    })

    await expect(
      useCase.decide({
        context: CONTEXT,
        kind: 'redelivery_authorized',
        occurrenceId: '00000000-0000-4000-8000-000000000010',
      }),
    ).rejects.toMatchObject({ code: 'CONTRACTOR_CONVERSATION_NOT_AUTHORIZED', status: 403 })
    expect(reads).toEqual([])
    expect(writes).toEqual([])

    // A lista (consulta, D22) segue no recorte inteiro.
    expect(await useCase.list({ context: CONTEXT })).toEqual([])
  })
})

describe('GET /client/me/permissions (spec 348 T4b, D21)', () => {
  function handler(input: {
    readonly permissions: CompanyContext['permissions']
    readonly read: () => Promise<{ readonly occurrenceConversation: boolean }>
  }) {
    const handleRequest = createRequestHandler({
      createCorrelationId: () => CORRELATION_ID,
      frontendOrigins: [FRONTEND_ORIGIN],
      logger: { error() {}, info() {}, warn() {} },
      requestTimeoutSeconds: 10,
      router: createTestRouter({
        context: authenticatedContext(input.permissions),
        routes: createContractorPermissionsRoutes({ readPermissions: input.read }),
      }),
    })
    return (request: Request) => handleRequest(request, { timeout() {} })
  }

  test('devolve a chave efetiva da conta, sem cache', async () => {
    const handle = handler({
      permissions: new Set(['deliveries.track'] as const),
      read: async () => ({ occurrenceConversation: true }),
    })

    const response = await handle(jsonRequest({ method: 'GET', path: '/client/me/permissions' }))

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ data: { occurrenceConversation: true } })
  })

  test('exige deliveries.track', async () => {
    const handle = handler({
      permissions: new Set(['fleet.read'] as const),
      read: async () => ({ occurrenceConversation: true }),
    })

    const response = await handle(jsonRequest({ method: 'GET', path: '/client/me/permissions' }))

    expect(response.status).toBe(403)
  })

  test('conta sem vínculo recebe o CONTRACTOR_NOT_BOUND do portal', async () => {
    const handle = handler({
      permissions: new Set(['deliveries.track'] as const),
      read: async () => {
        throw new ContractorNotBoundError()
      },
    })

    const response = await handle(jsonRequest({ method: 'GET', path: '/client/me/permissions' }))

    expect(response.status).toBe(403)
    expect((await responseApiError(response)).code).toBe('CONTRACTOR_NOT_BOUND')
  })
})
