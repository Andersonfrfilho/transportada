/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { createRequestHandler } from '../../src/http/request-handler.service.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import type { Contractor } from '../../src/delivery-clients/application/contractor.port.js'
import { createContractorRoutes } from '../../src/delivery-clients/presentation/contractor.routes.js'
import {
  authenticatedContext,
  COMPANY_CONTEXT,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
  responseApiError,
} from '../fixtures/freight-region-http.fixture.js'

const CONTRACTOR_ID = '00000000-0000-4000-8000-000000000701'

const CONTRACTOR: Contractor = {
  closingPeriod: 'monthly',
  displayName: 'Spani Atacadista',
  id: CONTRACTOR_ID,
  notes: '',
  portalConversationEnabled: false,
  reportEmail: 'contas@spani.test',
  showPickupsInPortal: true,
  status: 'active',
  taxId: '30290856000160',
}

function createFixture(permissions?: CompanyContext['permissions']) {
  const calls: Record<string, unknown[]> = {
    create: [],
    portalConversation: [],
    portalPickups: [],
    update: [],
  }

  const record = <TResult>(name: string, result: TResult) => ({
    async execute(input: Record<string, unknown>) {
      calls[name]?.push(structuredClone(input))
      return result
    },
  })

  const routes = createContractorRoutes({
    createContractor: record('create', CONTRACTOR),
    getByTaxId: record('getByTaxId', CONTRACTOR),
    getContractor: record('getContractor', CONTRACTOR),
    listContractors: record('listContractors', { items: [CONTRACTOR], nextCursor: null }),
    setPortalConversation: record('portalConversation', {
      ...CONTRACTOR,
      portalConversationEnabled: true,
    }),
    setShowPickupsInPortal: record('portalPickups', {
      ...CONTRACTOR,
      showPickupsInPortal: false,
    }),
    updateContractor: record('update', CONTRACTOR),
  })

  const handleRequest = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(permissions ?? COMPANY_CONTEXT.permissions),
      routes,
    }),
  })

  return { calls, handle: (request: Request) => handleRequest(request, { timeout() {} }) }
}

describe('as rotas do contratante (spec 060 T008)', () => {
  test('cria o contratante com o documento canonicalizado', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({
        body: { closingPeriod: 'fortnightly', taxId: '30.290.856-0001-60' },
        method: 'POST',
        path: '/contractors',
      }),
    )

    expect(response.status).toBe(201)
    expect(fixture.calls.create).toEqual([
      {
        context: COMPANY_CONTEXT,
        taxId: '30290856000160',
        values: { closingPeriod: 'fortnightly' },
      },
    ])
  })

  /** Vazio é lote que se exporta à mão, e é o padrão: recusá-lo obrigaria a inventar um e-mail. */
  test('aceita relatório sem destinatário, e recusa endereço inválido', async () => {
    const fixture = createFixture()

    const empty = await fixture.handle(
      jsonRequest({
        body: { reportEmail: '' },
        method: 'PATCH',
        path: `/contractors/${CONTRACTOR_ID}`,
      }),
    )
    expect(empty.status).toBe(200)

    const invalid = await fixture.handle(
      jsonRequest({
        body: { reportEmail: 'não-é-email' },
        method: 'PATCH',
        path: `/contractors/${CONTRACTOR_ID}`,
      }),
    )
    expect(invalid.status).toBe(400)
  })

  /**
   * Ler é `fleet.read` porque o roteiro consulta; escrever é `settings.manage` porque o período de
   * fechamento e o destinatário do relatório decidem para quem o dinheiro é cobrado. As rotas do
   * feriado do município (mesma regra de permissão) estão em `test/business-calendar-rules/`.
   */
  test('quem cuida da frota lê, mas não muda o período de fechamento', async () => {
    const fixture = createFixture(new Set(['fleet.read', 'fleet.manage']))

    expect(
      (await fixture.handle(jsonRequest({ method: 'GET', path: '/contractors' }))).status,
    ).toBe(200)
    const refused = await fixture.handle(
      jsonRequest({
        body: { closingPeriod: 'fortnightly' },
        method: 'PATCH',
        path: `/contractors/${CONTRACTOR_ID}`,
      }),
    )
    expect(refused.status).toBe(403)
    expect((await responseApiError(refused)).code).toBe('FORBIDDEN')
  })
})

describe('a chave do cliente para conversa e ocorrência pelo portal (spec 348 T4b, D21)', () => {
  test('a leitura do cliente publica portalConversationEnabled', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `/contractors/${CONTRACTOR_ID}` }),
    )

    expect(response.status).toBe(200)
    expect(((await response.json()) as { data: Record<string, unknown> }).data).toMatchObject({
      portalConversationEnabled: false,
    })
  })

  test('PUT /portal-conversation grava com users.manage e devolve a chave', async () => {
    const fixture = createFixture(new Set(['users.manage'] as const))

    const response = await fixture.handle(
      jsonRequest({
        body: { enabled: true },
        method: 'PUT',
        path: `/contractors/${CONTRACTOR_ID}/portal-conversation`,
      }),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      data: { contractorId: CONTRACTOR_ID, enabled: true },
    })
    expect(fixture.calls.portalConversation).toMatchObject([{ enabled: true, id: CONTRACTOR_ID }])
  })

  /** Dar conversa é conceder acesso: settings.manage, que administra o cadastro, não basta. */
  test('settings.manage não liga a conversa, nem pela rota própria nem pelo PATCH', async () => {
    const fixture = createFixture(new Set(['settings.manage'] as const))

    const put = await fixture.handle(
      jsonRequest({
        body: { enabled: true },
        method: 'PUT',
        path: `/contractors/${CONTRACTOR_ID}/portal-conversation`,
      }),
    )
    expect(put.status).toBe(403)

    const patch = await fixture.handle(
      jsonRequest({
        body: { portalConversationEnabled: true },
        method: 'PATCH',
        path: `/contractors/${CONTRACTOR_ID}`,
      }),
    )
    expect(patch.status).toBe(400)
    expect((await responseApiError(patch)).code).toBe('INVALID_REQUEST')
    expect(fixture.calls.portalConversation).toEqual([])
    expect(fixture.calls.update).toEqual([])
  })

  test('PUT recusa corpo sem booleano', async () => {
    const fixture = createFixture(new Set(['users.manage'] as const))

    for (const body of [{}, { enabled: 'true' }, { enabled: true, extra: 1 }]) {
      const response = await fixture.handle(
        jsonRequest({
          body,
          method: 'PUT',
          path: `/contractors/${CONTRACTOR_ID}/portal-conversation`,
        }),
      )
      expect(response.status).toBe(400)
    }
    expect(fixture.calls.portalConversation).toEqual([])
  })
})

describe('a chave "Mostrar Coletas no portal" do cliente (spec 354 RF-B6)', () => {
  const PATH = `/contractors/${CONTRACTOR_ID}/portal-pickups`

  test('a leitura do cliente publica showPickupsInPortal', async () => {
    const fixture = createFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: `/contractors/${CONTRACTOR_ID}` }),
    )

    expect(((await response.json()) as { data: Record<string, unknown> }).data).toMatchObject({
      showPickupsInPortal: true,
    })
  })

  test('PUT grava com users.manage, leva o correlationId para a auditoria e devolve a chave', async () => {
    const fixture = createFixture(new Set(['users.manage'] as const))

    const response = await fixture.handle(
      jsonRequest({ body: { enabled: false }, method: 'PUT', path: PATH }),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: { contractorId: CONTRACTOR_ID, enabled: false } })
    expect(fixture.calls.portalPickups).toMatchObject([
      { correlationId: CORRELATION_ID, enabled: false, id: CONTRACTOR_ID },
    ])
  })

  test('settings.manage não basta, nem pela rota própria nem pelo PATCH do cadastro', async () => {
    const fixture = createFixture(new Set(['settings.manage'] as const))

    const put = await fixture.handle(
      jsonRequest({ body: { enabled: false }, method: 'PUT', path: PATH }),
    )
    expect(put.status).toBe(403)

    const patch = await fixture.handle(
      jsonRequest({
        body: { showPickupsInPortal: false },
        method: 'PATCH',
        path: `/contractors/${CONTRACTOR_ID}`,
      }),
    )
    expect(patch.status).toBe(400)
    expect(fixture.calls.portalPickups).toEqual([])
    expect(fixture.calls.update).toEqual([])
  })

  test('PUT recusa corpo sem booleano ou com campo a mais', async () => {
    const fixture = createFixture(new Set(['users.manage'] as const))

    for (const body of [{}, { enabled: 'false' }, { enabled: false, extra: 1 }]) {
      const response = await fixture.handle(jsonRequest({ body, method: 'PUT', path: PATH }))
      expect(response.status).toBe(400)
    }
    expect(fixture.calls.portalPickups).toEqual([])
  })
})
