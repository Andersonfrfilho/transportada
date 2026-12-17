/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * O crachá do worker (ADR-0047): `client_credentials` no Keycloak, bearer na API, e a empresa do
 * pedido no `x-company-id`. O segredo nunca aparece em erro.
 */
import { describe, expect, test } from 'bun:test'

import { createWhatsAppCommandSettlementApiGateway } from '../../src/whatsapp-command-settlement/infrastructure/whatsapp-command-settlement-api.gateway.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000001801'
const REQUEST_ID = '00000000-0000-4000-8000-000000001802'
const CONFIGURATION = {
  apiBaseUrl: 'https://api.example.test/',
  clientId: 'transportada-worker',
  clientSecret: 'segredo-de-mentira',
  tokenUrl: 'https://identity.example.test/token',
} as const

type Captured = { readonly init: RequestInit | undefined; readonly url: string }

function fakeFetch(options: { readonly apiStatus?: number; readonly body?: unknown } = {}) {
  const captured: Captured[] = []
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({ init, url: String(url) })
    if (String(url) === CONFIGURATION.tokenUrl) {
      return Response.json({ access_token: 'token-de-maquina', expires_in: 300 })
    }
    return new Response(
      JSON.stringify(options.body ?? { data: { message: 'resumo', outcome: 'settled' } }),
      { status: options.apiStatus ?? 200 },
    )
  }) as typeof globalThis.fetch
  return { captured, fetch }
}

describe('gateway da liquidação (spec 144 T014)', () => {
  test('POST na rota do pedido, com bearer, empresa no cabeçalho e o veredito como dica', async () => {
    const { captured, fetch } = fakeFetch()
    const gateway = createWhatsAppCommandSettlementApiGateway({
      configuration: CONFIGURATION,
      fetch,
    })

    const result = await gateway.settle({
      companyId: COMPANY_ID,
      hint: 'settle',
      requestId: REQUEST_ID,
    })

    expect(result).toEqual({ message: 'resumo', outcome: 'settled' })
    const call = captured.at(-1)
    expect(call?.url).toBe(
      `https://api.example.test/whatsapp-command-requests/${REQUEST_ID}/settlement`,
    )
    expect(call?.init?.method).toBe('POST')
    const headers = call?.init?.headers as Record<string, string>
    expect(headers.authorization).toBe('Bearer token-de-maquina')
    expect(headers['x-company-id']).toBe(COMPANY_ID)
    expect(JSON.parse(String(call?.init?.body))).toEqual({ hint: 'settle' })
  })

  test('o token é reusado entre pedidos enquanto não vence', async () => {
    const { captured, fetch } = fakeFetch()
    const gateway = createWhatsAppCommandSettlementApiGateway({
      configuration: CONFIGURATION,
      fetch,
    })
    await gateway.settle({ companyId: COMPANY_ID, hint: 'settle', requestId: REQUEST_ID })
    await gateway.settle({ companyId: COMPANY_ID, hint: 'resume', requestId: REQUEST_ID })
    expect(captured.filter((call) => call.url === CONFIGURATION.tokenUrl)).toHaveLength(1)
  })

  test('resposta sem mensagem devolve só o desfecho', async () => {
    const { fetch } = fakeFetch({ body: { data: { outcome: 'waiting' } } })
    const gateway = createWhatsAppCommandSettlementApiGateway({
      configuration: CONFIGURATION,
      fetch,
    })
    expect(
      await gateway.settle({ companyId: COMPANY_ID, hint: 'settle', requestId: REQUEST_ID }),
    ).toEqual({ message: undefined, outcome: 'waiting' })
  })

  test('recusa da API vira erro com o status, sem corpo nem segredo', async () => {
    const { fetch } = fakeFetch({ apiStatus: 403, body: { secret: CONFIGURATION.clientSecret } })
    const gateway = createWhatsAppCommandSettlementApiGateway({
      configuration: CONFIGURATION,
      fetch,
    })

    const failure = await gateway
      .settle({ companyId: COMPANY_ID, hint: 'settle', requestId: REQUEST_ID })
      .then(
        () => undefined,
        (error: unknown) => error,
      )

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toBe('whatsapp_command_settlement_request_failed:403')
    expect((failure as Error).message).not.toContain(CONFIGURATION.clientSecret)
  })

  test('spec 355: a entrega do grupo, a mensagem do grupo e a oferta chegam do corpo da resposta', async () => {
    const { fetch } = fakeFetch({
      body: {
        data: {
          billingOffer: { count: 2, shortCode: 'AB3K' },
          delivery: { group: '120363025555555555@g.us' },
          groupMessage: { mentionRequester: true, text: 'Pedido AB3K' },
          outcome: 'settled',
        },
      },
    })
    const gateway = createWhatsAppCommandSettlementApiGateway({
      configuration: CONFIGURATION,
      fetch,
    })
    expect(
      await gateway.settle({ companyId: COMPANY_ID, hint: 'settle', requestId: REQUEST_ID }),
    ).toEqual({
      delivery: { group: '120363025555555555@g.us' },
      groupMessage: { mentionRequester: true, text: 'Pedido AB3K' },
      message: undefined,
      outcome: 'settled',
    })
  })

  test("spec 355: 'actor_meta' e 'none' passam como vieram; resposta de API antiga não traz delivery", async () => {
    for (const delivery of ['actor_meta', 'none'] as const) {
      const { fetch } = fakeFetch({
        body: { data: { delivery, message: 'x', outcome: 'settled' } },
      })
      const gateway = createWhatsAppCommandSettlementApiGateway({
        configuration: CONFIGURATION,
        fetch,
      })
      const result = await gateway.settle({
        companyId: COMPANY_ID,
        hint: 'settle',
        requestId: REQUEST_ID,
      })
      expect(result.delivery).toBe(delivery)
    }
  })

  test('spec 355: delivery desconhecido ou malformado vira none, nunca Meta', async () => {
    for (const delivery of ['whatsapp', 42, { group: '' }, { group: 7 }, {}]) {
      const { fetch } = fakeFetch({
        body: { data: { delivery, message: 'x', outcome: 'settled' } },
      })
      const gateway = createWhatsAppCommandSettlementApiGateway({
        configuration: CONFIGURATION,
        fetch,
      })
      expect(
        (await gateway.settle({ companyId: COMPANY_ID, hint: 'settle', requestId: REQUEST_ID }))
          .delivery,
      ).toBe('none')
    }
  })

  test('spec 355: groupMessage malformado é descartado', async () => {
    const { fetch } = fakeFetch({
      body: {
        data: { delivery: { group: 'a@g.us' }, groupMessage: { text: 3 }, outcome: 'settled' },
      },
    })
    const gateway = createWhatsAppCommandSettlementApiGateway({
      configuration: CONFIGURATION,
      fetch,
    })
    expect(
      (await gateway.settle({ companyId: COMPANY_ID, hint: 'settle', requestId: REQUEST_ID }))
        .groupMessage,
    ).toBeUndefined()
  })

  test('spec 355 T4.4: expirar ofertas é POST na rota própria, com bearer e a empresa no cabeçalho', async () => {
    const { captured, fetch } = fakeFetch({ body: { data: { expired: 3 } } })
    const gateway = createWhatsAppCommandSettlementApiGateway({
      configuration: CONFIGURATION,
      fetch,
    })

    expect(await gateway.expireBillingOffers({ companyId: COMPANY_ID })).toEqual({ expired: 3 })

    const call = captured.at(-1)
    expect(call?.url).toBe(
      'https://api.example.test/whatsapp-command-requests/billing-offers/expire',
    )
    expect(call?.init?.method).toBe('POST')
    const headers = call?.init?.headers as Record<string, string>
    expect(headers.authorization).toBe('Bearer token-de-maquina')
    expect(headers['x-company-id']).toBe(COMPANY_ID)
  })

  test('spec 355 T4.4: resposta sem contagem vale zero; recusa vira erro só com o status', async () => {
    const empty = fakeFetch({ body: { data: {} } })
    expect(
      await createWhatsAppCommandSettlementApiGateway({
        configuration: CONFIGURATION,
        fetch: empty.fetch,
      }).expireBillingOffers({ companyId: COMPANY_ID }),
    ).toEqual({ expired: 0 })

    const refused = fakeFetch({ apiStatus: 403, body: { secret: CONFIGURATION.clientSecret } })
    const failure = await createWhatsAppCommandSettlementApiGateway({
      configuration: CONFIGURATION,
      fetch: refused.fetch,
    })
      .expireBillingOffers({ companyId: COMPANY_ID })
      .then(
        () => undefined,
        (error: unknown) => error,
      )
    expect((failure as Error).message).toBe('whatsapp_command_offer_expiry_failed:403')
  })
})
