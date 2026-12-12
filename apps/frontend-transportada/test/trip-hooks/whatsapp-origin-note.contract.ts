/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.2: o cliente da rota de origem e a linha "Pedido pelo WhatsApp…". Dados sintéticos: telefone e grupo de
 * teste. A linha só existe quando a API devolve a origem: 404, erro, carregando e sem permissão não mostram nada.
 */
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'

import { renderWithQueryClient, settle, type RenderedComponent } from './renderHook.helper'

import '../../src/modules/shared/i18n/i18n.service'
import { WhatsappOriginNote } from '../../src/modules/shared/WhatsappOriginNote.component'
import {
  createWhatsappCommandOriginClient,
  WHATSAPP_COMMAND_ORIGINS_PATH,
  WhatsappCommandOriginRequestError,
  type WhatsappCommandOrigin,
  type WhatsappCommandOriginClient,
} from '../../src/modules/shared/whatsappCommandOriginClient.service'

const ID = '11111111-1111-4111-8111-111111111111'
const ORIGIN: WhatsappCommandOrigin = {
  channel: 'evolution_group',
  groupName: 'Escritório Fiscal',
  requestedAt: '2026-12-10T12:00:00.000Z',
  requesterPhone: '5511911110001',
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
    status,
  })
}

function clientWith(respond: (request: Request) => Promise<Response>, requests: Request[] = []) {
  return createWhatsappCommandOriginClient({
    apiUrl: 'http://api.test',
    fetch: (request) => {
      requests.push(request)
      return respond(request)
    },
    getAccessToken: () => Promise.resolve('token-de-teste'),
  })
}

describe('cliente da rota de origem (spec 355 T5.2)', () => {
  it('pede kind e id por query, com o token, e devolve a origem', async () => {
    const requests: Request[] = []
    const client = clientWith(() => Promise.resolve(jsonResponse(200, { data: ORIGIN })), requests)

    expect(await client.get({ id: ID, kind: 'cte_batch' })).toEqual(ORIGIN)

    const url = new URL(requests[0]?.url ?? '')
    expect(url.pathname).toBe(WHATSAPP_COMMAND_ORIGINS_PATH)
    expect(url.searchParams.get('kind')).toBe('cte_batch')
    expect(url.searchParams.get('id')).toBe(ID)
    expect(requests[0]?.headers.get('authorization')).toBe('Bearer token-de-teste')
    expect(requests[0]?.method).toBe('GET')
  })

  it('404 é "sem origem" (null), não erro', async () => {
    const client = clientWith(() =>
      Promise.resolve(jsonResponse(404, { error: { code: 'WHATSAPP_COMMAND_ORIGIN_NOT_FOUND' } })),
    )

    expect(await client.get({ id: ID, kind: 'billing_invoice' })).toBeNull()
  })

  it('403, 500, rede caída e corpo fora do contrato viram erro', async () => {
    for (const respond of [
      () => Promise.resolve(jsonResponse(403, { error: { code: 'FORBIDDEN' } })),
      () => Promise.resolve(jsonResponse(500, {})),
      () => Promise.reject(new Error('rede')),
      () => Promise.resolve(jsonResponse(200, { data: { ...ORIGIN, groupJid: 'x@g.us' } })),
      () => Promise.resolve(jsonResponse(200, { data: { ...ORIGIN, channel: 'meta_direct' } })),
    ]) {
      const failure = await clientWith(respond)
        .get({ id: ID, kind: 'cte_batch' })
        .catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(WhatsappCommandOriginRequestError)
    }
  })
})

const fakes: { calls: string[]; get: () => Promise<WhatsappCommandOrigin | null> } = {
  calls: [],
  get: () => Promise.resolve(ORIGIN),
}
const client: WhatsappCommandOriginClient = {
  get: ({ id, kind }) => {
    fakes.calls.push(`${kind}:${id}`)
    return fakes.get()
  },
}

void mock.module('@/modules/shared/whatsappCommandOriginClient.provider', () => ({
  getWhatsappCommandOriginClient: () => client,
}))

let rendered: RenderedComponent | undefined

async function mount(
  props: Readonly<{ enabled: boolean; kind: 'billing_invoice' | 'cte_batch' }>,
): Promise<void> {
  rendered = await renderWithQueryClient(createElement(WhatsappOriginNote, { ...props, id: ID }))
  await settle()
}

describe('linha "Pedido pelo WhatsApp" (spec 355 T5.2)', () => {
  beforeEach(() => {
    fakes.calls = []
    fakes.get = () => Promise.resolve(ORIGIN)
  })

  afterEach(async () => {
    rendered?.unmount()
    rendered = undefined
    await settle()
  })

  it('com origem mostra grupo, telefone formatado e data, no lote e na fatura', async () => {
    for (const kind of ['cte_batch', 'billing_invoice'] as const) {
      await mount({ enabled: true, kind })

      const note = document.querySelector('[role="note"]')
      expect(note?.textContent).toContain('Pedido pelo WhatsApp, grupo Escritório Fiscal')
      expect(note?.textContent).toContain('por +55 (11) 91111-0001')
      expect(note?.textContent).toContain('em ')
      expect(note?.textContent).not.toContain('5511911110001')
      expect(fakes.calls.at(-1)).toBe(`${kind}:${ID}`)
      rendered?.unmount()
      rendered = undefined
      await settle()
    }
  })

  it('sem origem (404) não mostra nada', async () => {
    fakes.get = () => Promise.resolve(null)

    await mount({ enabled: true, kind: 'cte_batch' })

    expect(document.querySelector('[role="note"]')).toBeNull()
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  it('erro da API não mostra nada nem alerta', async () => {
    fakes.get = () => Promise.reject(new WhatsappCommandOriginRequestError('X'))

    await mount({ enabled: true, kind: 'billing_invoice' })

    expect(document.querySelector('[role="note"]')).toBeNull()
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  it('carregando não ocupa lugar na tela', async () => {
    fakes.get = () => new Promise(() => undefined)

    await mount({ enabled: true, kind: 'cte_batch' })

    expect(document.querySelector('[role="note"]')).toBeNull()
    expect(document.body.textContent ?? '').toBe('')
  })

  it('sem permissão de leitura a origem nem é pedida', async () => {
    await mount({ enabled: false, kind: 'cte_batch' })

    expect(fakes.calls).toEqual([])
    expect(document.querySelector('[role="note"]')).toBeNull()
  })
})
