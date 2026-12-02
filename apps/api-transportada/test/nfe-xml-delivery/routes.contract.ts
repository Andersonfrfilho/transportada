/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1 (RF3): as duas portas do envio do XML, pelo roteador de verdade — permissão de cada uma, corpo estrito,
 * o que chega ao caso de uso e o código HTTP de cada resultado (CA06: `201` quando saiu agora, `200` quando tudo já
 * tinha saído; CA07: a recusa do caso de uso chega intacta).
 */
import { describe, expect, test } from 'bun:test'

import { createRequestHandler } from '../../src/http/request-handler.service.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import type {
  NfeXmlDeliveryState,
  ReadNfeXmlDeliveryStateInput,
  SendNfeXmlToClientInput,
  SendNfeXmlToClientResult,
} from '../../src/nfe-xml-delivery/application/nfe-xml-delivery.port.js'
import {
  NfeXmlDocumentNotAuthorizedError,
  NfeXmlDocumentNotFoundError,
} from '../../src/nfe-xml-delivery/domain/nfe-xml-delivery.error.js'
import { createNfeXmlDeliveryRoutes } from '../../src/nfe-xml-delivery/presentation/nfe-xml-delivery.routes.js'
import {
  authenticatedContext,
  COMPANY_CONTEXT,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
} from '../fixtures/freight-region-http.fixture.js'

const TRIP_ID = '00000000-0000-4000-8000-000000003490'
const DOCUMENT_ID = '00000000-0000-4000-8000-000000003491'
const CONTACT_ID = '00000000-0000-4000-8000-000000003492'
const DRIVER_ID = '00000000-0000-4000-8000-000000003493'
const DRIVER_PATH = `/me/trips/current/documents/${DOCUMENT_ID}/nfe-xml-delivery`
const OFFICE_PATH = `/trips/${TRIP_ID}/documents/${DOCUMENT_ID}/nfe-xml-delivery`
const IDEMPOTENCY_KEY = 'nfe-xml-request-0001'

const DRIVER_PERMISSIONS: CompanyContext['permissions'] = new Set(['trip.read', 'trip.report'])
const OFFICE_PERMISSIONS: CompanyContext['permissions'] = new Set([
  'fleet.read',
  'occurrences.resolve',
])

const VALID_BODY = {
  idempotencyKey: IDEMPOTENCY_KEY,
  recipients: [{ contactId: CONTACT_ID }, { address: 'Novo@Cliente.com.br', saveToClient: true }],
} as const

function result(outcome: 'already_sent' | 'queued'): SendNfeXmlToClientResult {
  return {
    documentId: DOCUMENT_ID,
    requestId: '00000000-0000-4000-8000-000000003499',
    results: [
      {
        addressMasked: 'c•••@cliente.com.br',
        addressSource: 'client',
        contactId: CONTACT_ID,
        deliveryId: '00000000-0000-4000-8000-000000003498',
        outcome,
        reason: null,
        requestedAt: '2026-12-01T17:32:00.000Z',
      },
    ],
  }
}

const STATE: NfeXmlDeliveryState = {
  clientHasRegistered: true,
  dailyRemaining: 3,
  deliveries: [],
  documentId: DOCUMENT_ID,
  recipients: [
    {
      addressMasked: 'c•••@cliente.com.br',
      contactId: CONTACT_ID,
      label: null,
      nfeRecipient: false,
      preselected: true,
      source: 'client',
      stopRecipientId: null,
    },
  ],
  required: true,
}

function buildHarness(input: {
  readonly driverId?: null | string
  readonly permissions: CompanyContext['permissions']
  readonly send?: (request: SendNfeXmlToClientInput) => Promise<SendNfeXmlToClientResult>
}) {
  const calls: SendNfeXmlToClientInput[] = []
  const reads: ReadNfeXmlDeliveryStateInput[] = []
  const routes = createNfeXmlDeliveryRoutes({
    readNfeXmlDeliveryState: async (request) => {
      reads.push(request)
      return STATE
    },
    resolveDriverId: async () => (input.driverId === undefined ? DRIVER_ID : input.driverId),
    sendNfeXmlToClient: async (request) => {
      calls.push(request)
      return input.send === undefined ? result('queued') : input.send(request)
    },
  })
  const handleRequest = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({ context: authenticatedContext(input.permissions), routes }),
  })
  return {
    calls,
    get: (path: string) => handleRequest(jsonRequest({ method: 'GET', path }), { timeout() {} }),
    reads,
    post: (path: string, body: unknown) =>
      handleRequest(jsonRequest({ body, method: 'POST', path }), { timeout() {} }),
  }
}

async function errorCode(response: Response): Promise<string> {
  return ((await response.json()) as { readonly error: { readonly code: string } }).error.code
}

describe('motorista: POST /me/trips/current/documents/:documentId/nfe-xml-delivery', () => {
  test('chama o caso de uso como motorista do app, na viagem atual, e responde 201 quando saiu', async () => {
    const harness = buildHarness({ permissions: DRIVER_PERMISSIONS })

    const response = await harness.post(DRIVER_PATH, VALID_BODY)

    expect(response.status).toBe(201)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ data: result('queued') })
    expect(harness.calls).toEqual([
      {
        companyId: COMPANY_CONTEXT.companyId,
        correlationId: CORRELATION_ID,
        idempotencyKey: IDEMPOTENCY_KEY,
        recipients: [
          { contactId: CONTACT_ID, kind: 'contact' },
          { address: 'Novo@Cliente.com.br', kind: 'address', saveToClient: true },
        ],
        requester: {
          channel: 'app',
          driverId: DRIVER_ID,
          kind: 'driver',
          userId: COMPANY_CONTEXT.userId,
        },
        resend: false,
        target: { documentId: DOCUMENT_ID, scope: 'driver_current_trip' },
      },
    ])
  })

  test('a mesma chave de novo responde 200 com o pedido existente, sem expor o marcador de replay', async () => {
    const harness = buildHarness({
      permissions: DRIVER_PERMISSIONS,
      send: async () => ({ ...result('queued'), replayed: true }),
    })

    const response = await harness.post(DRIVER_PATH, VALID_BODY)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: result('queued') })
  })

  test('CA06: o mesmo pedido de novo responde 200 com "já enviado"', async () => {
    const harness = buildHarness({
      permissions: DRIVER_PERMISSIONS,
      send: async () => result('already_sent'),
    })

    const response = await harness.post(DRIVER_PATH, VALID_BODY)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: result('already_sent') })
  })

  test('CA07: nota de outra viagem chega como 404, sem dizer que existe', async () => {
    const harness = buildHarness({
      permissions: DRIVER_PERMISSIONS,
      send: async () => {
        throw new NfeXmlDocumentNotFoundError()
      },
    })

    const response = await harness.post(DRIVER_PATH, VALID_BODY)

    expect(response.status).toBe(404)
    expect(await errorCode(response)).toBe('NFE_XML_DOCUMENT_NOT_FOUND')
  })

  test('CA07: nota cancelada chega como 409', async () => {
    const harness = buildHarness({
      permissions: DRIVER_PERMISSIONS,
      send: async () => {
        throw new NfeXmlDocumentNotAuthorizedError('cancelled')
      },
    })

    const response = await harness.post(DRIVER_PATH, VALID_BODY)

    expect(response.status).toBe(409)
    expect(await errorCode(response)).toBe('NFE_XML_DOCUMENT_NOT_AUTHORIZED')
  })

  test('conta sem ficha de motorista é 409 DRIVER_NOT_REGISTERED e nada é pedido', async () => {
    const harness = buildHarness({ driverId: null, permissions: DRIVER_PERMISSIONS })

    const response = await harness.post(DRIVER_PATH, VALID_BODY)

    expect(response.status).toBe(409)
    expect(await errorCode(response)).toBe('DRIVER_NOT_REGISTERED')
    expect(harness.calls).toEqual([])
  })

  test('sem trip.report é 403', async () => {
    const harness = buildHarness({ permissions: new Set(['trip.read']) })

    const response = await harness.post(DRIVER_PATH, VALID_BODY)

    expect(response.status).toBe(403)
    expect(harness.calls).toEqual([])
  })
})

describe('painel: POST /trips/:id/documents/:documentId/nfe-xml-delivery', () => {
  test('chama o caso de uso como escritório, na viagem do caminho, com "enviar de novo"', async () => {
    const harness = buildHarness({ permissions: OFFICE_PERMISSIONS })

    const response = await harness.post(OFFICE_PATH, { ...VALID_BODY, resend: true })

    expect(response.status).toBe(201)
    expect(harness.calls[0]?.requester).toEqual({ kind: 'office', userId: COMPANY_CONTEXT.userId })
    expect(harness.calls[0]?.target).toEqual({
      documentId: DOCUMENT_ID,
      scope: 'trip',
      tripId: TRIP_ID,
    })
    expect(harness.calls[0]?.resend).toBe(true)
  })

  test('é occurrences.resolve: o motorista (trip.report) recebe 403', async () => {
    const harness = buildHarness({ permissions: DRIVER_PERMISSIONS })

    const response = await harness.post(OFFICE_PATH, VALID_BODY)

    expect(response.status).toBe(403)
    expect(harness.calls).toEqual([])
  })

  test('id de viagem que não é uuid não casa a rota (o roteador só casa uuid) e nada é pedido', async () => {
    const harness = buildHarness({ permissions: OFFICE_PERMISSIONS })

    const response = await harness.post(
      `/trips/nao-e-uuid/documents/${DOCUMENT_ID}/nfe-xml-delivery`,
      VALID_BODY,
    )

    expect(response.status).toBe(404)
    expect(harness.calls).toEqual([])
  })
})

describe('corpo estrito, igual nas duas portas', () => {
  const invalidBodies: readonly (readonly [string, unknown])[] = [
    ['chave desconhecida', { ...VALID_BODY, cc: ['outro@cliente.com.br'] }],
    ['sem destinatário', { ...VALID_BODY, recipients: [] }],
    [
      'seis destinatários',
      {
        ...VALID_BODY,
        recipients: Array.from({ length: 6 }, (_, index) => ({
          address: `contato${index}@cliente.com.br`,
        })),
      },
    ],
    [
      'o mesmo endereço duas vezes, em outra caixa',
      {
        ...VALID_BODY,
        recipients: [{ address: 'compras@cliente.com.br' }, { address: 'COMPRAS@cliente.com.br' }],
      },
    ],
    [
      'o mesmo contato duas vezes',
      { ...VALID_BODY, recipients: [{ contactId: CONTACT_ID }, { contactId: CONTACT_ID }] },
    ],
    [
      'contato e endereço no mesmo item',
      { ...VALID_BODY, recipients: [{ address: 'compras@cliente.com.br', contactId: CONTACT_ID }] },
    ],
    ['endereço sem forma de e-mail', { ...VALID_BODY, recipients: [{ address: 'compras' }] }],
    [
      'endereço com separador de cabeçalho',
      { ...VALID_BODY, recipients: [{ address: 'a@b.com,c@d.com' }] },
    ],
    ['contactId que não é uuid', { ...VALID_BODY, recipients: [{ contactId: '123' }] }],
    [
      'saveToClient num contato',
      { ...VALID_BODY, recipients: [{ contactId: CONTACT_ID, saveToClient: true }] },
    ],
    ['chave de idempotência curta', { ...VALID_BODY, idempotencyKey: 'curta' }],
    ['sem chave de idempotência', { recipients: VALID_BODY.recipients }],
    ['resend que não é booleano', { ...VALID_BODY, resend: 'sim' }],
  ]

  test.each(invalidBodies)('%s é 400 e nada é pedido', async (_name, body) => {
    for (const [path, permissions] of [
      [DRIVER_PATH, DRIVER_PERMISSIONS],
      [OFFICE_PATH, OFFICE_PERMISSIONS],
    ] as const) {
      const harness = buildHarness({ permissions })
      const response = await harness.post(path, body)
      expect(response.status).toBe(400)
      expect(harness.calls).toEqual([])
    }
  })

  test('cinco destinatários é o teto e passa', async () => {
    const harness = buildHarness({ permissions: DRIVER_PERMISSIONS })
    const recipients = Array.from({ length: 5 }, (_, index) => ({
      address: `contato${index}@cliente.com.br`,
    }))

    const response = await harness.post(DRIVER_PATH, { ...VALID_BODY, recipients })

    expect(response.status).toBe(201)
    expect(harness.calls[0]?.recipients).toHaveLength(5)
  })
})

describe('T2: os destinatários da parada e da nota voltam pela referência da leitura', () => {
  test('stopRecipientId e nfeRecipient chegam ao caso de uso como tipos próprios', async () => {
    const harness = buildHarness({ permissions: DRIVER_PERMISSIONS })
    const stopRecipientId = '00000000-0000-4000-8000-000000003497'

    const response = await harness.post(DRIVER_PATH, {
      ...VALID_BODY,
      recipients: [{ stopRecipientId }, { nfeRecipient: true }],
    })

    expect(response.status).toBe(201)
    expect(harness.calls[0]?.recipients).toEqual([
      { kind: 'stop_recipient', stopRecipientId },
      { kind: 'nfe_recipient' },
    ])
  })

  test.each([
    ['nfeRecipient falso', [{ nfeRecipient: false }]],
    ['stopRecipientId que não é uuid', [{ stopRecipientId: 'x' }]],
    ['nfeRecipient repetido', [{ nfeRecipient: true }, { nfeRecipient: true }]],
  ])('%s é 400', async (_name, recipients) => {
    const harness = buildHarness({ permissions: DRIVER_PERMISSIONS })
    const response = await harness.post(DRIVER_PATH, { ...VALID_BODY, recipients })
    expect(response.status).toBe(400)
    expect(harness.calls).toEqual([])
  })
})

describe('T2: GET do estado do envio', () => {
  test('motorista lê com trip.read, pela viagem atual, sem cache', async () => {
    const harness = buildHarness({ permissions: new Set(['trip.read']) })

    const response = await harness.get(DRIVER_PATH)

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ data: STATE })
    expect(harness.reads).toEqual([
      {
        companyId: COMPANY_CONTEXT.companyId,
        driverId: DRIVER_ID,
        target: { documentId: DOCUMENT_ID, scope: 'driver_current_trip' },
      },
    ])
  })

  test('motorista sem ficha é 409 DRIVER_NOT_REGISTERED', async () => {
    const harness = buildHarness({ driverId: null, permissions: new Set(['trip.read']) })
    const response = await harness.get(DRIVER_PATH)
    expect(response.status).toBe(409)
    expect(harness.reads).toEqual([])
  })

  test('painel lê com fleet.read a viagem do caminho', async () => {
    const harness = buildHarness({ permissions: new Set(['fleet.read']) })

    const response = await harness.get(OFFICE_PATH)

    expect(response.status).toBe(200)
    expect(harness.reads).toEqual([
      {
        companyId: COMPANY_CONTEXT.companyId,
        driverId: null,
        target: { documentId: DOCUMENT_ID, scope: 'trip', tripId: TRIP_ID },
      },
    ])
  })

  test('sem a permissão de leitura é 403', async () => {
    const driver = buildHarness({ permissions: new Set(['fleet.read']) })
    expect((await driver.get(DRIVER_PATH)).status).toBe(403)
    const office = buildHarness({ permissions: new Set(['trip.read']) })
    expect((await office.get(OFFICE_PATH)).status).toBe(403)
  })
})
