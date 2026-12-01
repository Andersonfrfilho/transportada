/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import { createPendingItemsClient } from '../../src/modules/pending-items/shared/pendingItemsClient.service'

const REQUEST_ID = '00000000-0000-4000-8000-000000000a01'
const API_ITEM = {
  details: {
    blockReason: null,
    confirmable: 'true',
    documentNumber: '48114',
    documentSeries: '1',
    reason: 'Loja mudou',
    requestedAt: '2026-12-01T12:00:00.000Z',
    requesterName: 'Maria Compras',
    tripId: '00000000-0000-4000-8000-000000000a02',
  },
  entityId: REQUEST_ID,
  entityType: 'addressChangeRequest',
  kind: 'contractorAddressChangeRequested',
  label: 'Av. Dr. Pedro Rosa, 120 - Centro, Sertãozinho/SP · CEP 14160-000',
} as const

function clientWith(respond: (request: Request) => Response, requests: Request[] = []) {
  return createPendingItemsClient({
    apiUrl: 'https://api.example.test',
    fetch: (input, init) => {
      const request = new Request(input, init)
      requests.push(request)
      return Promise.resolve(respond(request))
    },
    getAccessToken: () => Promise.resolve('synthetic-token'),
  })
}

describe('spec 348 T4c: o pedido de endereço da contratante em Pendências', () => {
  test('lê o pedido confirmável', async () => {
    const client = clientWith(() => Response.json({ data: [API_ITEM], page: { nextCursor: null } }))
    const page = await client.listPendingItems({})
    expect(page.items[0]).toEqual({
      details: {
        blockReason: null,
        confirmable: true,
        documentNumber: '48114',
        documentSeries: '1',
        reason: 'Loja mudou',
        requestedAt: '2026-12-01T12:00:00.000Z',
        requesterName: 'Maria Compras',
        tripId: '00000000-0000-4000-8000-000000000a02',
      },
      entityId: REQUEST_ID,
      entityType: 'addressChangeRequest',
      kind: 'contractorAddressChangeRequested',
      label: API_ITEM.label,
    })
  })

  test('com motivo de bloqueio nunca é confirmável, mesmo que a API diga sim', async () => {
    const blocked = {
      ...API_ITEM,
      details: {
        ...API_ITEM.details,
        blockReason: 'not_in_trip',
        confirmable: 'true',
        tripId: null,
      },
    }
    const client = clientWith(() => Response.json({ data: [blocked], page: { nextCursor: null } }))
    const [item] = (await client.listPendingItems({})).items
    expect(item?.kind === 'contractorAddressChangeRequested' ? item.details : null).toMatchObject({
      blockReason: 'not_in_trip',
      confirmable: false,
    })
  })

  test('motivo de bloqueio fora da lista fechada é resposta inválida', async () => {
    const odd = { ...API_ITEM, details: { ...API_ITEM.details, blockReason: 'whatever' } }
    const client = clientWith(() => Response.json({ data: [odd], page: { nextCursor: null } }))
    const failure = await client.listPendingItems({}).then(
      () => null,
      (error: unknown) => error,
    )
    expect(String(failure)).toContain('PENDING_ITEMS_INVALID_RESPONSE')
  })

  test('confirmar e recusar vão às rotas do pedido, sem corpo', async () => {
    const requests: Request[] = []
    const client = clientWith(() => Response.json({ data: {} }), requests)
    await client.decideContractorAddressChange({ decision: 'confirm', requestId: REQUEST_ID })
    await client.decideContractorAddressChange({ decision: 'refuse', requestId: REQUEST_ID })
    expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual(
      [
        `POST /contractor-address-change-requests/${REQUEST_ID}/confirm`,
        `POST /contractor-address-change-requests/${REQUEST_ID}/refuse`,
      ],
    )
  })
})
