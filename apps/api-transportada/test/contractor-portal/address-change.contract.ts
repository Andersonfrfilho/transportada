/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T4c (D23, CA08): a alteração de endereço pelo portal. Três camadas aqui — a regra da janela
 * (pura), o caso de uso (com portas falsas) e as rotas (com o roteador real). A prova contra o
 * Postgres mora em `test/integration/contractor-address-change.integration.ts`.
 */
import { describe, expect, test } from 'bun:test'

import {
  type AddressChangeDecisionCandidate,
  type AddressChangeRequestRecord,
  type AddressChangeTarget,
  type ContractorAddressChangeRepositoryPort,
  createContractorAddressChangeUseCase,
  formatAddressChangeLabel,
} from '../../src/contractor-portal/application/contractor-address-change.use-case.js'
import {
  type AddressChangeBlockReason,
  type AddressChangeEligibilityInput,
  resolveAddressChangeEligibility,
} from '../../src/contractor-portal/domain/address-change-eligibility.policy.js'
import {
  createContractorAddressChangeOfficeRoutes,
  createContractorAddressChangeRoutes,
} from '../../src/contractor-portal/presentation/contractor-address-change.routes.js'
import { createRequestHandler } from '../../src/http/request-handler.service.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  authenticatedContext,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
} from '../fixtures/freight-region-http.fixture.js'

const ACCESS_KEY = `3526${'1'.repeat(40)}`
const REQUEST_ID = '00000000-0000-4000-8000-000000000a01'

const NOT_IN_TRIP: AddressChangeEligibilityInput = {
  deliveredAt: null,
  separationStatus: null,
  tripStatus: null,
}

describe('a janela da alteração de endereço (spec 348 D23)', () => {
  const cases: readonly [string, AddressChangeEligibilityInput, AddressChangeBlockReason | null][] =
    [
      ['Recebida (fora de viagem)', NOT_IN_TRIP, null],
      [
        'Em separação: pendente, viagem em rascunho',
        { ...NOT_IN_TRIP, separationStatus: 'pending', tripStatus: 'draft' },
        null,
      ],
      [
        'Em separação: separada, viagem carregando',
        { ...NOT_IN_TRIP, separationStatus: 'separated', tripStatus: 'loading' },
        null,
      ],
      [
        'Carga embarcada',
        { ...NOT_IN_TRIP, separationStatus: 'loaded', tripStatus: 'loading' },
        'loaded',
      ],
      [
        'A caminho (despachada)',
        { ...NOT_IN_TRIP, separationStatus: 'loaded', tripStatus: 'dispatched' },
        'in_transit',
      ],
      [
        'A caminho (em trânsito)',
        { ...NOT_IN_TRIP, separationStatus: 'loaded', tripStatus: 'in_transit' },
        'in_transit',
      ],
      [
        'A caminho (rota de entrega)',
        { ...NOT_IN_TRIP, separationStatus: 'loaded', tripStatus: 'on_delivery_route' },
        'in_transit',
      ],
      [
        'Entregue pelo status',
        { ...NOT_IN_TRIP, separationStatus: 'delivered', tripStatus: 'completed' },
        'delivered',
      ],
      [
        'Entregue pela hora, antes do despacho (spec 182)',
        { deliveredAt: new Date(), separationStatus: 'separated', tripStatus: 'loading' },
        'delivered',
      ],
      [
        'Devolvida',
        { ...NOT_IN_TRIP, separationStatus: 'returned', tripStatus: 'in_transit' },
        'returned',
      ],
      [
        'Viagem cancelada sem soltar a nota',
        { ...NOT_IN_TRIP, separationStatus: 'pending', tripStatus: 'cancelled' },
        'trip_closed',
      ],
    ]

  for (const [name, input, reason] of cases) {
    test(`${name} → ${reason ?? 'permitida'}`, () => {
      const result = resolveAddressChangeEligibility(input)
      expect(result.allowed ? null : result.reason).toBe(reason)
    })
  }
})

describe('o rótulo do endereço pedido', () => {
  test('junta rua, número, complemento, bairro, cidade/UF e CEP formatado', () => {
    expect(
      formatAddressChangeLabel({
        city: 'Sertãozinho',
        complement: 'Loja 2',
        district: 'Centro',
        number: '120',
        postalCode: '14160000',
        state: 'SP',
        street: 'Av. Dr. Pedro Rosa',
      }),
    ).toBe('Av. Dr. Pedro Rosa, 120 - Loja 2 - Centro, Sertãozinho/SP · CEP 14160-000')
  })

  test('sem complemento nem bairro', () => {
    expect(
      formatAddressChangeLabel({
        city: 'Ribeirão Preto',
        complement: null,
        district: null,
        number: 'S/N',
        postalCode: '14010000',
        state: 'SP',
        street: 'Rua A',
      }),
    ).toBe('Rua A, S/N - Ribeirão Preto/SP · CEP 14010-000')
  })
})

const ADDRESS = {
  city: 'Sertãozinho',
  complement: null,
  district: 'Centro',
  number: '120',
  postalCode: '14160000',
  state: 'SP',
  street: 'Av. Dr. Pedro Rosa',
} as const

const PENDING: AddressChangeRequestRecord = {
  ...ADDRESS,
  cityCode: '3551702',
  createdAt: new Date('2026-12-01T12:00:00Z'),
  decidedAt: null,
  decisionNote: null,
  id: REQUEST_ID,
  reason: 'Loja mudou',
  status: 'pending',
}

const CONTEXT: CompanyContext = {
  companyId: '00000000-0000-4000-8000-000000000001',
  kind: 'company',
  membershipId: '00000000-0000-4000-8000-000000000002',
  permissions: new Set(['trip.manage'] as const),
  roles: ['operator'],
  userId: '00000000-0000-4000-8000-000000000003',
}

function createUseCaseFixture(input: {
  readonly candidate?: AddressChangeDecisionCandidate | null
  readonly claim?: boolean
  readonly overrideFails?: boolean
  readonly target?: AddressChangeTarget | null
}) {
  const calls: { method: string; input: unknown }[] = []
  const record = (method: string) => (value: unknown) => {
    calls.push({ input: value, method })
  }
  const repository: ContractorAddressChangeRepositoryPort = {
    async attachOverride(value) {
      record('attachOverride')(value)
    },
    async claimDecision(value) {
      record('claimDecision')(value)
      return input.claim ?? true
    },
    async findForDecision() {
      return input.candidate === undefined ? null : input.candidate
    },
    async findLatestRequest() {
      return null
    },
    async findTarget() {
      return input.target === undefined ? null : input.target
    },
    async insertPending(value) {
      record('insertPending')(value)
      return PENDING
    },
    async releaseClaim(value) {
      record('releaseClaim')(value)
    },
    async resolveCityCode() {
      return '3551702'
    },
  }
  const useCase = createContractorAddressChangeUseCase({
    async applyOverride(value) {
      record('applyOverride')(value)
      if (input.overrideFails === true) throw new Error('override failed')
      return { id: 'override-1' }
    },
    repository,
    resolveScope: async () => ({ contractorIds: ['c'], taxIds: ['12345678000190'] }),
  })
  return { calls, useCase }
}

function candidate(document: Partial<AddressChangeDecisionCandidate['document']>) {
  return {
    document: {
      deliveredAt: null,
      separationStatus: 'pending',
      tripDocumentId: 'trip-document-1',
      tripId: 'trip-1',
      tripStatus: 'draft',
      ...document,
    },
    request: PENDING,
    requesterName: 'Maria Compras',
  } satisfies AddressChangeDecisionCandidate
}

describe('o caso de uso da alteração de endereço', () => {
  test('pedido fora da janela é 409 com o motivo, e nada é gravado', async () => {
    const fixture = createUseCaseFixture({
      target: {
        ...NOT_IN_TRIP,
        deliveredAt: null,
        nfeDocumentId: 'doc',
        separationStatus: 'loaded',
        tripDocumentId: 't',
        tripId: 'trip',
        tripStatus: 'loading',
      },
    })
    await expect(
      fixture.useCase.request({
        accessKey: ACCESS_KEY,
        address: ADDRESS,
        context: CONTEXT,
        reason: null,
      }),
    ).rejects.toMatchObject({ code: 'ADDRESS_CHANGE_NOT_ALLOWED', status: 409 })
    expect(fixture.calls.map((call) => call.method)).toEqual([])
  })

  test('nota de outro (ou inexistente) responde como nota inexistente', async () => {
    const fixture = createUseCaseFixture({ target: null })
    await expect(
      fixture.useCase.read({ accessKey: ACCESS_KEY, context: CONTEXT }),
    ).rejects.toMatchObject({ code: 'CONTRACTOR_DELIVERY_NOT_FOUND', status: 404 })
  })

  test('pedido na janela grava com a conta do contexto e o código IBGE resolvido', async () => {
    const fixture = createUseCaseFixture({
      target: {
        ...NOT_IN_TRIP,
        deliveredAt: null,
        nfeDocumentId: 'doc',
        tripDocumentId: null,
        tripId: null,
      },
    })
    await fixture.useCase.request({
      accessKey: ACCESS_KEY,
      address: ADDRESS,
      context: CONTEXT,
      reason: 'Loja mudou',
    })
    expect(fixture.calls).toEqual([
      {
        input: {
          address: ADDRESS,
          cityCode: '3551702',
          companyId: CONTEXT.companyId,
          nfeDocumentId: 'doc',
          reason: 'Loja mudou',
          requestedByMembershipId: CONTEXT.membershipId,
        },
        method: 'insertPending',
      },
    ])
  })

  test('confirmar trava, aplica o desvio com a contratante como quem pediu e liga o desvio ao pedido', async () => {
    const fixture = createUseCaseFixture({ candidate: candidate({}) })
    await expect(
      fixture.useCase.confirm({ context: CONTEXT, requestId: REQUEST_ID }),
    ).resolves.toEqual({
      id: REQUEST_ID,
      status: 'confirmed',
    })
    expect(fixture.calls.map((call) => call.method)).toEqual([
      'claimDecision',
      'applyOverride',
      'attachOverride',
    ])
    expect(fixture.calls[1]?.input).toEqual({
      context: CONTEXT,
      documentId: 'trip-document-1',
      newAddress: { cityCode: '3551702', number: '120', postalCode: '14160000' },
      newLabel: 'Av. Dr. Pedro Rosa, 120 - Centro, Sertãozinho/SP · CEP 14160-000',
      reason: 'Loja mudou',
      requestedBy: 'Contratante pelo portal: Maria Compras',
      tripId: 'trip-1',
    })
  })

  test('confirmar nota que embarcou depois do pedido é 409 com o motivo, sem trava', async () => {
    const fixture = createUseCaseFixture({ candidate: candidate({ separationStatus: 'loaded' }) })
    await expect(
      fixture.useCase.confirm({ context: CONTEXT, requestId: REQUEST_ID }),
    ).rejects.toMatchObject({
      code: 'ADDRESS_CHANGE_NOT_ALLOWED',
    })
    expect(fixture.calls).toEqual([])
  })

  test('confirmar nota fora de viagem é 409 ADDRESS_CHANGE_NOT_IN_TRIP', async () => {
    const fixture = createUseCaseFixture({
      candidate: candidate({
        separationStatus: null,
        tripDocumentId: null,
        tripId: null,
        tripStatus: null,
      }),
    })
    await expect(
      fixture.useCase.confirm({ context: CONTEXT, requestId: REQUEST_ID }),
    ).rejects.toMatchObject({
      code: 'ADDRESS_CHANGE_NOT_IN_TRIP',
    })
  })

  test('dois cliques: quem perde a trava recebe 409 e não aplica desvio', async () => {
    const fixture = createUseCaseFixture({ candidate: candidate({}), claim: false })
    await expect(
      fixture.useCase.confirm({ context: CONTEXT, requestId: REQUEST_ID }),
    ).rejects.toMatchObject({
      code: 'ADDRESS_CHANGE_ALREADY_DECIDED',
    })
    expect(fixture.calls.map((call) => call.method)).toEqual(['claimDecision'])
  })

  test('o desvio falhou: a trava é desfeita e o erro sobe', async () => {
    const fixture = createUseCaseFixture({ candidate: candidate({}), overrideFails: true })
    await expect(
      fixture.useCase.confirm({ context: CONTEXT, requestId: REQUEST_ID }),
    ).rejects.toThrow('override failed')
    expect(fixture.calls.map((call) => call.method)).toEqual([
      'claimDecision',
      'applyOverride',
      'releaseClaim',
    ])
  })

  test('pedido já decidido é 409; inexistente é 404', async () => {
    const decided = createUseCaseFixture({
      candidate: { ...candidate({}), request: { ...PENDING, status: 'refused' } },
    })
    await expect(
      decided.useCase.refuse({ context: CONTEXT, note: null, requestId: REQUEST_ID }),
    ).rejects.toMatchObject({
      code: 'ADDRESS_CHANGE_ALREADY_DECIDED',
    })
    const missing = createUseCaseFixture({ candidate: null })
    await expect(
      missing.useCase.refuse({ context: CONTEXT, note: null, requestId: REQUEST_ID }),
    ).rejects.toMatchObject({
      code: 'ADDRESS_CHANGE_REQUEST_NOT_FOUND',
      status: 404,
    })
  })

  test('recusar vale mesmo com a nota já embarcada, e guarda a observação', async () => {
    const fixture = createUseCaseFixture({ candidate: candidate({ separationStatus: 'loaded' }) })
    await fixture.useCase.refuse({ context: CONTEXT, note: 'Já saiu', requestId: REQUEST_ID })
    expect(fixture.calls).toEqual([
      {
        input: {
          companyId: CONTEXT.companyId,
          decidedByMembershipId: CONTEXT.membershipId,
          decisionNote: 'Já saiu',
          requestId: REQUEST_ID,
          status: 'refused',
        },
        method: 'claimDecision',
      },
    ])
  })
})

function createRoutesFixture(permissions: CompanyContext['permissions']) {
  const calls: { method: string; input: unknown }[] = []
  const handleRequest = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(permissions),
      routes: [
        ...createContractorAddressChangeRoutes({
          useCase: {
            async read(input) {
              calls.push({ input, method: 'read' })
              return { eligibility: { allowed: false, reason: 'loaded' }, request: PENDING }
            },
            async request(input) {
              calls.push({ input, method: 'request' })
              return PENDING
            },
          },
        }),
        ...createContractorAddressChangeOfficeRoutes({
          useCase: {
            async confirm(input) {
              calls.push({ input, method: 'confirm' })
              return { id: input.requestId, status: 'confirmed' }
            },
            async refuse(input) {
              calls.push({ input, method: 'refuse' })
              return { id: input.requestId, status: 'refused' }
            },
          },
        }),
      ],
    }),
  })
  return { calls, handle: (request: Request) => handleRequest(request, { timeout() {} }) }
}

const TRACK = new Set(['deliveries.track'] as const)
const TRIP_MANAGE = new Set(['trip.manage'] as const)
const PATH = `/client/me/deliveries/${ACCESS_KEY}/address-change`

describe('as rotas da alteração de endereço', () => {
  test('a leitura devolve a janela e o pedido sem id interno nem código IBGE', async () => {
    const fixture = createRoutesFixture(TRACK)
    const response = await fixture.handle(jsonRequest({ method: 'GET', path: PATH }))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const body = (await response.json()) as {
      data: { eligibility: unknown; request: Record<string, unknown> }
    }
    expect(body.data.eligibility).toEqual({ allowed: false, reason: 'loaded' })
    expect(Object.keys(body.data.request).sort()).toEqual([
      'city',
      'complement',
      'createdAt',
      'decidedAt',
      'decisionNote',
      'district',
      'number',
      'postalCode',
      'reason',
      'state',
      'status',
      'street',
    ])
  })

  test('o pedido normaliza CEP e UF e responde 201', async () => {
    const fixture = createRoutesFixture(TRACK)
    const response = await fixture.handle(
      jsonRequest({
        body: {
          city: ' Sertãozinho ',
          number: '120',
          postalCode: '14160-000',
          state: 'sp',
          street: 'Av. Dr. Pedro Rosa',
          reason: '',
        },
        method: 'POST',
        path: PATH,
      }),
    )
    expect(response.status).toBe(201)
    expect(fixture.calls[0]?.input).toMatchObject({
      accessKey: ACCESS_KEY,
      address: {
        city: 'Sertãozinho',
        complement: null,
        district: null,
        number: '120',
        postalCode: '14160000',
        state: 'SP',
        street: 'Av. Dr. Pedro Rosa',
      },
      reason: null,
    })
  })

  const invalidBodies: readonly [string, Record<string, unknown>][] = [
    ['CEP curto', { city: 'X', number: '1', postalCode: '1416', state: 'SP', street: 'R' }],
    [
      'UF inexistente',
      { city: 'X', number: '1', postalCode: '14160000', state: 'XX', street: 'R' },
    ],
    ['sem rua', { city: 'X', number: '1', postalCode: '14160000', state: 'SP', street: ' ' }],
    [
      'campo a mais (id da nota)',
      { city: 'X', documentId: 'x', number: '1', postalCode: '14160000', state: 'SP', street: 'R' },
    ],
  ]
  for (const [name, body] of invalidBodies) {
    test(`recusa ${name} com 400`, async () => {
      const fixture = createRoutesFixture(TRACK)
      const response = await fixture.handle(jsonRequest({ body, method: 'POST', path: PATH }))
      expect(response.status).toBe(400)
      expect(fixture.calls).toEqual([])
    })
  }

  test('o portal exige deliveries.track; trip.manage não basta', async () => {
    const fixture = createRoutesFixture(TRIP_MANAGE)
    const response = await fixture.handle(jsonRequest({ method: 'GET', path: PATH }))
    expect(response.status).toBe(403)
  })

  test('confirmar e recusar exigem trip.manage; a contratante recebe 403', async () => {
    const fixture = createRoutesFixture(TRACK)
    const confirm = await fixture.handle(
      jsonRequest({
        method: 'POST',
        path: `/contractor-address-change-requests/${REQUEST_ID}/confirm`,
      }),
    )
    const refuse = await fixture.handle(
      jsonRequest({
        body: {},
        method: 'POST',
        path: `/contractor-address-change-requests/${REQUEST_ID}/refuse`,
      }),
    )
    expect([confirm.status, refuse.status]).toEqual([403, 403])
    expect(fixture.calls).toEqual([])
  })

  test('o escritório recusa com observação', async () => {
    const fixture = createRoutesFixture(TRIP_MANAGE)
    const response = await fixture.handle(
      jsonRequest({
        body: { note: 'Endereço fora da rota' },
        method: 'POST',
        path: `/contractor-address-change-requests/${REQUEST_ID}/refuse`,
      }),
    )
    expect(response.status).toBe(200)
    expect(fixture.calls[0]?.input).toMatchObject({
      note: 'Endereço fora da rota',
      requestId: REQUEST_ID,
    })
  })
})
