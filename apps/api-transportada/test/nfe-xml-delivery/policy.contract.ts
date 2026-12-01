/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1: as regras puras do envio do XML ao cliente. CA06 (repetir não duplica; falha permite repetir) e CA07
 * (motorista de outra viagem e nota cancelada são recusados) vivem aqui; o caso de uso da T2 só as aplica.
 */
import { describe, expect, test } from 'bun:test'

import { NFE_DOCUMENT_STATUSES } from '../../src/database/nfe.schema.js'
import {
  assertDriverReachesDocument,
  assertNfeXmlDailyLimit,
  assertNfeXmlDocumentSendable,
  deriveNfeXmlDeliveryBaseKey,
  isNfeXmlChannelAllowed,
  planNfeXmlRecipient,
  type NfeXmlDeliveryAttempt,
} from '../../src/nfe-xml-delivery/domain/nfe-xml-delivery.policy.js'
import {
  NFE_XML_DELIVERY_CHANNELS,
  NFE_XML_DELIVERY_KEY_MAX_LENGTH,
  NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY,
  NFE_XML_DELIVERY_REQUESTER_KINDS,
} from '../../src/shared/nfe-xml-delivery.constant.js'
import type { ApiError } from '../../src/shared/api.error.js'

const DOCUMENT_ID = '00000000-0000-4000-8000-000000003491'
const OTHER_DOCUMENT_ID = '00000000-0000-4000-8000-000000003492'
const TRIP_ID = '00000000-0000-4000-8000-000000003493'
const OTHER_TRIP_ID = '00000000-0000-4000-8000-000000003494'
const ADDRESS = 'compras@cliente.com.br'
const BASE_KEY = deriveNfeXmlDeliveryBaseKey({ address: ADDRESS, nfeDocumentId: DOCUMENT_ID })

function captured(run: () => void): { readonly code: string; readonly status: number } | null {
  try {
    run()
  } catch (error) {
    const apiError = error as ApiError
    return { code: apiError.code, status: apiError.status }
  }
  return null
}

function attempt(
  status: NfeXmlDeliveryAttempt['status'],
  number: number,
  key = BASE_KEY,
): NfeXmlDeliveryAttempt {
  return { attempt: number, deliveryKey: key, id: crypto.randomUUID(), status }
}

describe('CA07: só nota autorizada (ou ainda sem assinatura) sai ao cliente', () => {
  test.each(['cancelled', 'denied'] as const)('nota %s é recusada com 409', (status) => {
    expect(captured(() => assertNfeXmlDocumentSendable(status))).toEqual({
      code: 'NFE_XML_DOCUMENT_NOT_AUTHORIZED',
      status: 409,
    })
  })

  test('todo outro status da nota sai, sem trava por status (D4)', () => {
    const allowed = NFE_DOCUMENT_STATUSES.filter(
      (status) => !['cancelled', 'denied'].includes(status),
    )
    expect(allowed).toEqual(['authorized', 'unsigned'])
    for (const status of allowed)
      expect(captured(() => assertNfeXmlDocumentSendable(status))).toBeNull()
  })
})

describe('CA07: o motorista só alcança nota viva da viagem atual dele', () => {
  const notFound = { code: 'NFE_XML_DOCUMENT_NOT_FOUND', status: 404 }

  test('nota da viagem atual, vínculo vivo: alcança', () => {
    expect(
      captured(() =>
        assertDriverReachesDocument({
          currentTripId: TRIP_ID,
          document: { releasedAt: null, tripId: TRIP_ID },
        }),
      ),
    ).toBeNull()
  })

  test('nota de outra viagem responde como inexistente', () => {
    expect(
      captured(() =>
        assertDriverReachesDocument({
          currentTripId: TRIP_ID,
          document: { releasedAt: null, tripId: OTHER_TRIP_ID },
        }),
      ),
    ).toEqual(notFound)
  })

  test('nota liberada da viagem (solta, deixada para trás) responde como inexistente', () => {
    expect(
      captured(() =>
        assertDriverReachesDocument({
          currentTripId: TRIP_ID,
          document: { releasedAt: new Date('2026-12-01T12:00:00Z'), tripId: TRIP_ID },
        }),
      ),
    ).toEqual(notFound)
  })

  test('sem viagem atual ou sem nota: inexistente', () => {
    expect(
      captured(() =>
        assertDriverReachesDocument({
          currentTripId: null,
          document: { releasedAt: null, tripId: TRIP_ID },
        }),
      ),
    ).toEqual(notFound)
    expect(
      captured(() => assertDriverReachesDocument({ currentTripId: TRIP_ID, document: null })),
    ).toEqual(notFound)
  })
})

describe('CA06: a chave de cada destinatário', () => {
  test('é a mesma para o mesmo endereço em outra caixa ou com espaço', () => {
    expect(
      deriveNfeXmlDeliveryBaseKey({
        address: '  Compras@Cliente.COM.br ',
        nfeDocumentId: DOCUMENT_ID,
      }),
    ).toBe(BASE_KEY)
  })

  test('muda com a nota e com o endereço, e nunca leva o endereço em claro', () => {
    expect(
      deriveNfeXmlDeliveryBaseKey({ address: ADDRESS, nfeDocumentId: OTHER_DOCUMENT_ID }),
    ).not.toBe(BASE_KEY)
    expect(
      deriveNfeXmlDeliveryBaseKey({ address: 'fiscal@cliente.com.br', nfeDocumentId: DOCUMENT_ID }),
    ).not.toBe(BASE_KEY)
    expect(BASE_KEY).toMatch(/^nfe-xml:[0-9a-f-]{36}:[0-9a-f]{64}$/u)
    expect(BASE_KEY).not.toContain('cliente')
  })

  test('cabe na coluna mesmo com o sufixo de tentativa', () => {
    expect(`${BASE_KEY}:resend:999`.length).toBeLessThanOrEqual(NFE_XML_DELIVERY_KEY_MAX_LENGTH)
  })
})

describe('CA06: repetir o pedido não duplica; falha permite repetir', () => {
  test('primeira vez: envia com a chave base', () => {
    expect(planNfeXmlRecipient({ attempts: [], baseKey: BASE_KEY, resend: false })).toEqual({
      attempt: 0,
      deliveryKey: BASE_KEY,
      kind: 'send',
    })
  })

  test.each(['queued', 'sent'] as const)('última %s: "já enviado", nada novo sai', (status) => {
    const previous = attempt(status, 0)
    expect(planNfeXmlRecipient({ attempts: [previous], baseKey: BASE_KEY, resend: false })).toEqual(
      { kind: 'already_sent', previous },
    )
  })

  test.each(['failed', 'skipped'] as const)(
    'última %s: tenta de novo sem precisar de "enviar de novo"',
    (status) => {
      expect(
        planNfeXmlRecipient({ attempts: [attempt(status, 0)], baseKey: BASE_KEY, resend: false }),
      ).toEqual({ attempt: 1, deliveryKey: `${BASE_KEY}:retry:1`, kind: 'send' })
    },
  )

  test('"enviar de novo" explícito reenvia a quem já recebeu, com chave própria', () => {
    expect(
      planNfeXmlRecipient({ attempts: [attempt('sent', 0)], baseKey: BASE_KEY, resend: true }),
    ).toEqual({ attempt: 1, deliveryKey: `${BASE_KEY}:resend:1`, kind: 'send' })
  })

  test('decide pela tentativa mais nova, em qualquer ordem de leitura', () => {
    const attempts = [
      attempt('sent', 2, `${BASE_KEY}:retry:2`),
      attempt('failed', 0),
      attempt('failed', 1, `${BASE_KEY}:retry:1`),
    ]
    const plan = planNfeXmlRecipient({ attempts, baseKey: BASE_KEY, resend: false })
    expect(plan.kind).toBe('already_sent')
    expect(
      planNfeXmlRecipient({ attempts: attempts.toReversed(), baseKey: BASE_KEY, resend: true }),
    ).toEqual({ attempt: 3, deliveryKey: `${BASE_KEY}:resend:3`, kind: 'send' })
  })
})

describe('D7: no máximo 3 pedidos que mandam alguma coisa, por nota, por dia', () => {
  test('o teto é 3', () => {
    expect(NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY).toBe(3)
  })

  test('abaixo do teto passa; no teto, 429', () => {
    expect(
      captured(() => assertNfeXmlDailyLimit({ requestsToday: 2, sendsSomething: true })),
    ).toBeNull()
    expect(
      captured(() => assertNfeXmlDailyLimit({ requestsToday: 3, sendsSomething: true })),
    ).toEqual({ code: 'NFE_XML_DAILY_LIMIT_REACHED', status: 429 })
  })

  test('o pedido que só devolve "já enviado" nunca bate no teto (CA06: o segundo toque responde igual)', () => {
    expect(
      captured(() => assertNfeXmlDailyLimit({ requestsToday: 9, sendsSomething: false })),
    ).toBeNull()
  })
})

describe('quem pede e por onde (D3), a mesma tabela da CHECK do banco', () => {
  test('motorista pelo app ou bot; escritório pelo painel; automação sozinha', () => {
    const allowed = NFE_XML_DELIVERY_REQUESTER_KINDS.flatMap((kind) =>
      NFE_XML_DELIVERY_CHANNELS.filter((channel) => isNfeXmlChannelAllowed(kind, channel)).map(
        (channel) => `${kind}:${channel}`,
      ),
    )
    expect(allowed).toEqual(['driver:app', 'driver:whatsapp', 'office:panel', 'automation:auto'])
  })
})
