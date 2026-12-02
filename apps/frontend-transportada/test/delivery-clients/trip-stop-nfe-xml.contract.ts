/* Copyright (c) 2026 Ada Technology. MIT License. */
/**
 * Spec 349 T4: o XML da nota por parada no painel. A cópia por valor do vocabulário de e-mails do cliente tem de
 * trazer `nfe_xml` e bater com a API (contrato de paridade); o cliente HTTP bate nas rotas novas; a leitura recusa
 * item malformado.
 */
import { describe, expect, test } from 'bun:test'

import { DELIVERY_CLIENT_EMAIL_PURPOSES } from '../../src/modules/delivery-clients/shared/deliveryClientEmails.types'
import { createTripStopNfeXmlClient } from '../../src/modules/delivery-clients/shared/tripStopNfeXmlClient.service'
import {
  isValidNfeXmlAddress,
  tripStopNfeXmlListFromApi,
} from '../../src/modules/delivery-clients/shared/tripStopNfeXml.validation'

const STOP = {
  clientName: 'Loja',
  clientNeedsNfeXml: true,
  clientRecipients: [{ addressMasked: 'c•••@loja.test', contactId: 'c1', id: 'c1' }],
  effectiveRequired: true,
  required: null,
  stopId: 's1',
  stopRecipients: [],
}

describe('XML da nota por parada (spec 349 T4)', () => {
  test('paridade: o vocabulário do painel é o da API (os tipos de contato, com nfe_xml)', async () => {
    const source = await Bun.file(
      new URL(
        '../../../api-transportada/src/shared/delivery-client-email.constant.ts',
        import.meta.url,
      ),
    ).text()
    const declared = [
      ...source
        .match(/export const DELIVERY_CLIENT_EMAIL_PURPOSES = \[([^\]]*)\]/u)![1]!
        .matchAll(/'([a-z_]+)'/gu),
    ].map((match) => match[1])
    const nfeXml = source.match(/DELIVERY_CLIENT_NFE_XML_PURPOSE = '([a-z_]+)'/u)![1]
    expect([...DELIVERY_CLIENT_EMAIL_PURPOSES] as string[]).toEqual([
      ...declared,
      nfeXml,
    ] as string[])
  })

  test('lista e grava pelas rotas da viagem, com o id codificado', async () => {
    const requests: Array<{ body: string; method: string; url: string }> = []
    const client = createTripStopNfeXmlClient({
      apiUrl: 'https://api.example.test',
      fetch: async (input) => {
        const request = input as Request
        requests.push({ body: await request.text(), method: request.method, url: request.url })
        return new Response(JSON.stringify({ data: request.method === 'GET' ? [STOP] : STOP }), {
          status: 200,
        })
      },
      getAccessToken: () => Promise.resolve('token'),
    })

    expect(await client.list('t1')).toEqual([STOP])
    await client.save({
      stopId: 's1',
      tripId: 't1',
      values: {
        addresses: ['a@b.co'],
        contactIds: [],
        keepRecipientIds: [],
        required: true,
        saveToClient: false,
      },
    })

    expect(requests.map((item) => `${item.method} ${item.url}`)).toEqual([
      'GET https://api.example.test/trips/t1/nfe-xml-stops',
      'PUT https://api.example.test/trips/t1/stops/s1/nfe-xml',
    ])
    expect(JSON.parse(requests[1]?.body ?? '{}')).toMatchObject({ addresses: ['a@b.co'] })
  })

  test('a leitura recusa parada malformada e a guarda de e-mail espelha a da API', () => {
    expect(() =>
      tripStopNfeXmlListFromApi({ data: [{ ...STOP, effectiveRequired: 'sim' }] }),
    ).toThrow()
    expect(() => tripStopNfeXmlListFromApi({})).toThrow()
    expect(isValidNfeXmlAddress('a@b.co')).toBe(true)
    expect(isValidNfeXmlAddress('a@b.co,c@d.co')).toBe(false)
    expect(isValidNfeXmlAddress('sem-arroba')).toBe(false)
  })
})
