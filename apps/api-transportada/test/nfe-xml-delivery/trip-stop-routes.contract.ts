/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T4 (RF2, D2): as duas rotas do painel para o XML por parada — permissão de cada uma, corpo estrito e o que
 * chega ao caso de uso.
 */
import { describe, expect, test } from 'bun:test'

import { createRequestHandler } from '../../src/http/request-handler.service.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  TripStopNfeXmlClosedError,
  type TripStopNfeXml,
  type TripStopNfeXmlUseCase,
  type TripStopNfeXmlWrite,
} from '../../src/nfe-xml-delivery/application/trip-stop-nfe-xml.port.js'
import { createTripStopNfeXmlRoutes } from '../../src/nfe-xml-delivery/presentation/trip-stop-nfe-xml.routes.js'
import {
  authenticatedContext,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
} from '../fixtures/freight-region-http.fixture.js'

const TRIP_ID = '00000000-0000-4000-8000-000000003490'
const STOP_ID = '00000000-0000-4000-8000-000000003495'
const CONTACT_ID = '00000000-0000-4000-8000-000000003492'
const LIST_PATH = `/trips/${TRIP_ID}/nfe-xml-stops`
const STOP_PATH = `/trips/${TRIP_ID}/stops/${STOP_ID}/nfe-xml`

const READ: CompanyContext['permissions'] = new Set(['trip.read'])
const MANAGE: CompanyContext['permissions'] = new Set(['trip.read', 'trip.manage'])

const STOP: TripStopNfeXml = {
  clientName: 'Loja Central',
  clientNeedsNfeXml: true,
  clientRecipients: [{ addressMasked: 'c•••@loja.com.br', contactId: CONTACT_ID, id: CONTACT_ID }],
  effectiveRequired: true,
  required: null,
  stopId: STOP_ID,
  stopRecipients: [],
}

function harness(input: {
  readonly permissions: CompanyContext['permissions']
  readonly save?: () => Promise<TripStopNfeXml>
}) {
  const saves: { readonly values: TripStopNfeXmlWrite; readonly stopId: string }[] = []
  const stops: TripStopNfeXmlUseCase = {
    list: async () => [STOP],
    save: async (request) => {
      saves.push({ stopId: request.stopId, values: request.values })
      return input.save === undefined ? STOP : input.save()
    },
  }
  const handle = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(input.permissions),
      routes: createTripStopNfeXmlRoutes({ stops }),
    }),
  })
  return {
    get: (path: string) => handle(jsonRequest({ method: 'GET', path }), { timeout() {} }),
    put: (path: string, body: unknown) =>
      handle(jsonRequest({ body, method: 'PUT', path }), { timeout() {} }),
    saves,
  }
}

describe('painel: o XML por parada da viagem (spec 349 T4)', () => {
  test('GET lista as paradas com leitura de viagem e não guarda em cache', async () => {
    const response = await harness({ permissions: READ }).get(LIST_PATH)

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ data: [STOP] })
  })

  test('PUT exige trip.manage', async () => {
    const response = await harness({ permissions: READ }).put(STOP_PATH, { required: true })

    expect(response.status).toBe(403)
  })

  test('PUT entrega ao caso de uso a escolha, os contatos e os e-mails novos', async () => {
    const h = harness({ permissions: MANAGE })

    const response = await h.put(STOP_PATH, {
      addresses: ['Novo@Loja.com.br'],
      contactIds: [CONTACT_ID],
      required: true,
      saveToClient: true,
    })

    expect(response.status).toBe(200)
    expect(h.saves).toEqual([
      {
        stopId: STOP_ID,
        values: {
          addresses: ['Novo@Loja.com.br'],
          contactIds: [CONTACT_ID],
          keepRecipientIds: [],
          required: true,
          saveToClient: true,
        },
      },
    ])
  })

  test('PUT com só `required: null` volta a seguir o cadastro', async () => {
    const h = harness({ permissions: MANAGE })

    await h.put(STOP_PATH, { required: null })

    expect(h.saves[0]?.values).toEqual({
      addresses: [],
      contactIds: [],
      keepRecipientIds: [],
      required: null,
      saveToClient: false,
    })
  })

  test.each([
    ['chave desconhecida', { extra: 1, required: true }],
    ['sem required', { addresses: [] }],
    ['manter linha com id fora de forma', { keepRecipientIds: ['x'], required: true }],
    ['e-mail fora de forma', { addresses: ['sem-arroba'], required: true }],
    [
      'mais de 5 destinatários',
      { addresses: ['a@b.co', 'c@d.co', 'e@f.co', 'g@h.co', 'i@j.co', 'k@l.co'], required: true },
    ],
    ['e-mail repetido sem olhar a caixa', { addresses: ['A@b.co', 'a@B.co'], required: true }],
  ])('PUT recusa %s com 400', async (_label, body) => {
    const h = harness({ permissions: MANAGE })

    const response = await h.put(STOP_PATH, body)

    expect(response.status).toBe(400)
    expect(h.saves).toEqual([])
  })

  test('viagem que já saiu chega como 409', async () => {
    const h = harness({
      permissions: MANAGE,
      save: async () => {
        throw new TripStopNfeXmlClosedError()
      },
    })

    const response = await h.put(STOP_PATH, { required: true })

    expect(response.status).toBe(409)
    expect(
      ((await response.json()) as { readonly error: { readonly code: string } }).error.code,
    ).toBe('TRIP_STOP_NFE_XML_TRIP_CLOSED')
  })
})
