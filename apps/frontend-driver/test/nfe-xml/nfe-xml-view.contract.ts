/* Copyright (c) 2026 Ada Technology. MIT License. */
/** Spec 349 T5: o resumo da linha da nota, o destaque da parada e a referência que volta ao POST. */
import { describe, expect, it } from 'bun:test'

import type { NfeXmlDelivery, NfeXmlState } from '../../src/modules/nfe-xml/shared/nfeXml.types'
import {
  isStopHighlighted,
  looksLikeEmailAddress,
  resolveReasonKey,
  summarizeDeliveries,
  toRecipientRef,
} from '../../src/modules/nfe-xml/shared/nfeXmlView.service'

function delivery(overrides: Partial<NfeXmlDelivery>): NfeXmlDelivery {
  return {
    addressMasked: 'a***@loja.com.br',
    channel: 'app',
    deliveryId: crypto.randomUUID(),
    reason: null,
    requestedAt: '2026-12-01T17:00:00Z',
    sentAt: null,
    status: 'sent',
    ...overrides,
  }
}

function state(required: boolean, deliveries: readonly NfeXmlDelivery[]): NfeXmlState {
  return { clientHasRegistered: false, dailyRemaining: 3, deliveries, recipients: [], required }
}

describe('estado do XML na nota (spec 349 T5)', () => {
  it('sem envio nenhum, não há resumo', () => {
    expect(summarizeDeliveries([])).toEqual({ kind: 'none' })
  })

  it('enviado vence falha e conta os e-mails distintos', () => {
    const summary = summarizeDeliveries([
      delivery({ sentAt: '2026-12-01T17:05:00Z', requestedAt: '2026-12-01T17:04:00Z' }),
      delivery({ addressMasked: 'b***@loja.com.br', status: 'failed', reason: 'bounced' }),
    ])
    expect(summary).toEqual({ at: '2026-12-01T17:05:00Z', count: 1, kind: 'sent' })
  })

  it('só falha: mostra o motivo da mais recente', () => {
    expect(summarizeDeliveries([delivery({ reason: 'send_failed', status: 'failed' })])).toEqual({
      kind: 'failed',
      reason: 'send_failed',
    })
  })

  it('motivo desconhecido cai na frase genérica', () => {
    expect(resolveReasonKey('algo_novo')).toBe('generic')
    expect(resolveReasonKey('bounced')).toBe('bounced')
  })

  it('destaca a parada marcada enquanto nada saiu, e solta depois do envio', () => {
    expect(isStopHighlighted([state(true, [])])).toBe(true)
    expect(isStopHighlighted([state(true, [delivery({ status: 'failed' })])])).toBe(true)
    expect(isStopHighlighted([state(true, [delivery({})])])).toBe(false)
    expect(isStopHighlighted([state(false, [])])).toBe(false)
    expect(isStopHighlighted([undefined])).toBe(false)
  })

  it('devolve ao POST a referência certa de cada destinatário', () => {
    const base = {
      addressMasked: 'a***@x.com',
      contactId: null,
      label: null,
      nfeRecipient: false,
      preselected: true,
      source: 'client',
      stopRecipientId: null,
    } as const
    expect(toRecipientRef({ ...base, contactId: 'c1' })).toEqual({ contactId: 'c1' })
    expect(toRecipientRef({ ...base, stopRecipientId: 's1' })).toEqual({ stopRecipientId: 's1' })
    expect(toRecipientRef({ ...base, nfeRecipient: true })).toEqual({ nfeRecipient: true })
    expect(toRecipientRef(base)).toBeUndefined()
  })

  it('valida a forma do e-mail digitado', () => {
    expect(looksLikeEmailAddress('compras@loja.com.br')).toBe(true)
    expect(looksLikeEmailAddress('compras@loja')).toBe(false)
    expect(looksLikeEmailAddress('a@b.com, c@d.com')).toBe(false)
  })
})
