/* Copyright (c) 2026 Ada Technology. MIT License. */
/**
 * Spec 349 T5: o cliente da rota do motorista. O `GET` lê só endereços mascarados com a referência que o `POST` aceita de
 * volta; o `POST` leva `recipients` por referência e a `idempotencyKey` no corpo; resposta inválida é recusada.
 */
import { describe, expect, it } from 'bun:test'

import { createDriverConversationHttp } from '../../src/modules/conversation/shared/driverConversationsHttp.service'
import { createNfeXmlApi } from '../../src/modules/nfe-xml/shared/nfeXmlApi.service'

const DOCUMENT_ID = '0b9a4b8e-0000-4000-8000-000000000349'
const CONTACT_ID = '7d0c1a52-0000-4000-8000-000000000001'

function createApi(respond: (request: Request) => Response) {
  const requests: Request[] = []
  const api = createNfeXmlApi(
    createDriverConversationHttp({
      baseUrl: 'https://api.test',
      fetch: (request) => {
        requests.push(request.clone())
        return Promise.resolve(respond(request))
      },
      getAccessToken: () => Promise.resolve('token'),
    }),
  )
  return { api, requests }
}

describe('envio do XML ao cliente no app do motorista (spec 349 T5)', () => {
  it('lê destinatários mascarados, o estado e descarta o que não tem referência', async () => {
    const { api, requests } = createApi(
      () =>
        new Response(
          JSON.stringify({
            data: {
              clientHasRegistered: true,
              dailyRemaining: 2,
              deliveries: [
                {
                  addressMasked: 'c***@loja.com.br',
                  channel: 'auto',
                  deliveryId: 'd1',
                  reason: null,
                  requestedAt: '2026-12-01T17:32:00Z',
                  sentAt: '2026-12-01T17:32:05Z',
                  status: 'sent',
                },
                { deliveryId: 'x', requestedAt: 'a', status: 'desconhecido' },
              ],
              recipients: [
                {
                  addressMasked: 'c***@loja.com.br',
                  contactId: CONTACT_ID,
                  label: 'Compras',
                  nfeRecipient: false,
                  preselected: true,
                  source: 'client',
                  stopRecipientId: null,
                },
                { addressMasked: 'sem-referencia', source: 'client' },
              ],
              required: true,
            },
          }),
        ),
    )
    const state = await api.read(DOCUMENT_ID)
    expect(requests[0]?.method).toBe('GET')
    expect(new URL(requests[0]?.url ?? '').pathname).toBe(
      `/me/trips/current/documents/${DOCUMENT_ID}/nfe-xml-delivery`,
    )
    expect(state.required).toBe(true)
    expect(state.recipients).toHaveLength(1)
    expect(state.recipients[0]?.contactId).toBe(CONTACT_ID)
    expect(state.deliveries).toHaveLength(1)
    expect(state.deliveries[0]?.status).toBe('sent')
  })

  it('envia referências e a chave, sem `resend` quando é o primeiro envio', async () => {
    const { api, requests } = createApi(
      () =>
        new Response(
          JSON.stringify({
            data: {
              results: [
                {
                  addressMasked: 'c***@loja.com.br',
                  outcome: 'queued',
                  reason: null,
                  requestedAt: 'x',
                },
              ],
            },
          }),
          { status: 201 },
        ),
    )
    const outcome = await api.send({
      documentId: DOCUMENT_ID,
      idempotencyKey: 'chave-do-toque-0001',
      recipients: [{ contactId: CONTACT_ID }, { address: 'novo@loja.com.br', saveToClient: true }],
      resend: false,
    })
    expect(requests[0]?.method).toBe('POST')
    expect(await requests[0]?.json()).toEqual({
      idempotencyKey: 'chave-do-toque-0001',
      recipients: [{ contactId: CONTACT_ID }, { address: 'novo@loja.com.br', saveToClient: true }],
    })
    expect(outcome.results[0]?.outcome).toBe('queued')
  })

  it('leva `resend: true` quando o motorista pede "enviar de novo"', async () => {
    const { api, requests } = createApi(
      () => new Response(JSON.stringify({ data: { results: [] } })),
    )
    await api.send({
      documentId: DOCUMENT_ID,
      idempotencyKey: 'chave-do-toque-0002',
      recipients: [{ nfeRecipient: true }],
      resend: true,
    })
    expect(await requests[0]?.json()).toEqual({
      idempotencyKey: 'chave-do-toque-0002',
      recipients: [{ nfeRecipient: true }],
      resend: true,
    })
  })

  it('recusa a resposta que não é o contrato', async () => {
    const { api } = createApi(() => new Response(JSON.stringify({ data: { nada: true } })))
    const outcome = await api.read(DOCUMENT_ID).then(
      () => 'resolved',
      () => 'rejected',
    )
    expect(outcome).toBe('rejected')
  })
})
