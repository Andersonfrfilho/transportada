/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  ADDRESS_CHANGE_BLOCK_MESSAGES,
  EMPTY_ADDRESS_CHANGE_FORM,
  formatPostalCode,
  toAddressChangeInput,
  validateAddressChangeForm,
} from '../../src/modules/deliveries/shared/addressChangeForm.validation'
import { showsAddressChange } from '../../src/modules/deliveries/shared/deliveryStatus.service'
import { createPortalClient } from '../../src/modules/shared/portalClient.service'
import { toAddressChangeState } from '../../src/modules/shared/portalResponse.validation'
import type { Delivery } from '../../src/modules/shared/portal.types'

const ACCESS_KEY = `3526${'1'.repeat(40)}`

function delivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    accessKey: ACCESS_KEY,
    deliveredAt: null,
    destinationCity: null,
    destinationPoint: null,
    lastEvent: null,
    loadedAt: null,
    totalValue: '',
    destinationState: null,
    estimatedArrivalAt: null,
    issuedAt: '2026-08-27T09:00:00.000Z',
    number: '900001',
    recipientName: null,
    returnReason: null,
    separationStatus: null,
    series: '1',
    tripStatus: null,
    ...overrides,
  }
}

const REQUEST = {
  city: 'Sertãozinho',
  complement: null,
  createdAt: '2026-12-01T12:00:00.000Z',
  decidedAt: null,
  decisionNote: null,
  district: 'Centro',
  number: '120',
  postalCode: '14160000',
  reason: null,
  state: 'SP',
  status: 'pending',
  street: 'Av. Dr. Pedro Rosa',
}

describe('a janela do novo endereço vem do servidor (spec 348 T4c, D23)', () => {
  test('permitido vira blockReason nulo, e o último pedido vem junto', () => {
    const state = toAddressChangeState({
      data: { eligibility: { allowed: true, reason: null }, request: REQUEST },
    })
    expect(state.blockReason).toBeNull()
    expect(state.request?.status).toBe('pending')
    expect(state.request?.city).toBe('Sertãozinho')
  })

  test('cada motivo da lista fechada passa como veio e tem frase própria', () => {
    for (const reason of [
      'delivered',
      'in_transit',
      'loaded',
      'returned',
      'trip_closed',
    ] as const) {
      const state = toAddressChangeState({ data: { eligibility: { allowed: false, reason } } })
      expect(state.blockReason).toBe(reason)
      expect(ADDRESS_CHANGE_BLOCK_MESSAGES[reason]).not.toBe('')
    }
    expect(ADDRESS_CHANGE_BLOCK_MESSAGES.in_transit).toContain('fale com a transportadora')
  })

  /** Resposta que não se entende nunca oferece o formulário: ele terminaria num 409. */
  test('resposta estranha fica bloqueada, nunca permitida', () => {
    expect(toAddressChangeState(null).blockReason).toBe('trip_closed')
    expect(toAddressChangeState({ data: { eligibility: { allowed: 'yes' } } }).blockReason).toBe(
      'trip_closed',
    )
    expect(
      toAddressChangeState({ data: { eligibility: { allowed: false, reason: 'novo' } } })
        .blockReason,
    ).toBe('trip_closed')
    expect(
      toAddressChangeState({
        data: { eligibility: { allowed: true }, request: { ...REQUEST, status: 'cancelled' } },
      }).request,
    ).toBeNull()
  })

  test('a seção aparece até a entrega e some em entregue ou devolvida', () => {
    expect(showsAddressChange(delivery())).toBe(true)
    expect(showsAddressChange(delivery({ separationStatus: 'separated' }))).toBe(true)
    expect(showsAddressChange(delivery({ tripStatus: 'in_transit' }))).toBe(true)
    expect(showsAddressChange(delivery({ deliveredAt: '2026-12-01T10:00:00.000Z' }))).toBe(false)
    expect(showsAddressChange(delivery({ separationStatus: 'returned' }))).toBe(false)
  })
})

describe('o formulário do novo endereço', () => {
  const filled = {
    ...EMPTY_ADDRESS_CHANGE_FORM,
    city: ' Sertãozinho ',
    number: '120',
    postalCode: '14160-000',
    state: 'SP',
    street: 'Av. Dr. Pedro Rosa',
  }

  test('o CEP ganha o hífen enquanto digita e para em oito dígitos', () => {
    expect(formatPostalCode('14160')).toBe('14160')
    expect(formatPostalCode('141600001234')).toBe('14160-000')
    expect(formatPostalCode('14.160-000')).toBe('14160-000')
  })

  test('cobra CEP, rua, número, cidade e estado; bairro, complemento e motivo são opcionais', () => {
    expect(Object.keys(validateAddressChangeForm(EMPTY_ADDRESS_CHANGE_FORM)).sort()).toEqual([
      'city',
      'number',
      'postalCode',
      'state',
      'street',
    ])
    expect(validateAddressChangeForm(filled)).toEqual({})
    expect(validateAddressChangeForm({ ...filled, state: 'XX' }).state).toBeDefined()
  })

  test('o corpo leva só dígitos no CEP e texto aparado', () => {
    expect(toAddressChangeInput(ACCESS_KEY, filled)).toEqual({
      accessKey: ACCESS_KEY,
      city: 'Sertãozinho',
      complement: '',
      district: '',
      number: '120',
      postalCode: '14160000',
      reason: '',
      state: 'SP',
      street: 'Av. Dr. Pedro Rosa',
    })
  })
})

describe('o cliente do novo endereço', () => {
  test('lê e envia pela chave de acesso, sem a chave no corpo', async () => {
    const calls: { readonly init: RequestInit | undefined; readonly url: string }[] = []
    const responses = [
      Response.json({ data: { eligibility: { allowed: true, reason: null }, request: null } }),
      Response.json({ data: REQUEST }, { status: 201 }),
    ]
    const client = createPortalClient({
      apiUrl: 'https://api.test',
      fetch: (input, init) => {
        calls.push({ init, url: input instanceof Request ? input.url : input.toString() })
        return Promise.resolve(responses[calls.length - 1] ?? new Response(null, { status: 500 }))
      },
      getAccessToken: () => Promise.resolve('token'),
    })

    expect(await client.readAddressChange(ACCESS_KEY)).toEqual({ blockReason: null, request: null })
    const created = await client.requestAddressChange(
      toAddressChangeInput(ACCESS_KEY, {
        ...EMPTY_ADDRESS_CHANGE_FORM,
        city: 'Sertãozinho',
        number: '120',
        postalCode: '14160-000',
        state: 'SP',
        street: 'Av. Dr. Pedro Rosa',
      }),
    )

    expect(created?.status).toBe('pending')
    expect(calls.map((call) => [call.init?.method, call.url])).toEqual([
      ['GET', `https://api.test/client/me/deliveries/${ACCESS_KEY}/address-change`],
      ['POST', `https://api.test/client/me/deliveries/${ACCESS_KEY}/address-change`],
    ])
    const body = JSON.parse(calls[1]?.init?.body as string) as Record<string, unknown>
    expect(body['accessKey']).toBeUndefined()
    expect(body['postalCode']).toBe('14160000')
  })

  test('o erro do servidor chega com o código, para a tela dizer o que mudou', async () => {
    const client = createPortalClient({
      apiUrl: 'https://api.test',
      fetch: () =>
        Promise.resolve(
          Response.json(
            { error: { code: 'ADDRESS_CHANGE_NOT_ALLOWED', message: 'x' } },
            { status: 409 },
          ),
        ),
      getAccessToken: () => Promise.resolve('token'),
    })
    const failure = await client
      .requestAddressChange(toAddressChangeInput(ACCESS_KEY, EMPTY_ADDRESS_CHANGE_FORM))
      .then(
        () => null,
        (error: unknown) => error,
      )
    expect(failure).toMatchObject({ code: 'ADDRESS_CHANGE_NOT_ALLOWED', status: 409 })
  })
})

describe('o padrão visual da seção (regra de 10/11/2026)', () => {
  test('usa os componentes do design system e não declara input, select ou botão próprio', async () => {
    const source = await Bun.file(
      new URL('../../src/modules/deliveries/AddressChangeSection.component.tsx', import.meta.url),
    ).text()
    expect(source).not.toMatch(/<(input|select|button|textarea)\b/u)
    expect(source).not.toContain('style={')
    const css = await Bun.file(
      new URL('../../src/modules/deliveries/AddressChangeSection.module.css', import.meta.url),
    ).text()
    expect(css).not.toMatch(/\b(input|select|button)\b\s*[{,]/u)
    expect(css).not.toMatch(/\b(height|border-radius|background)\s*:/u)
  })
})
