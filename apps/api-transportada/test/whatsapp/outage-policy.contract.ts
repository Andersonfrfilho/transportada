/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 346 T1: o aviso de queda do WhatsApp só sai depois de conferir o estado real no Evolution, em duas leituras
 * com intervalo, e uma vez por queda. Estas são as regras de decisão, sem rede nem banco.
 */
import { describe, expect, test } from 'bun:test'

import {
  classifyWhatsAppDisconnection,
  decideWhatsAppOutageStep,
  WHATSAPP_OUTAGE_CONFIRMATION_GAP_MS,
  WHATSAPP_OUTAGE_UNREACHABLE_COOLDOWN_MS,
  type WhatsAppLiveCheck,
} from '../../src/whatsapp/domain/whatsapp-outage.policy.js'

const T0 = Date.parse('2026-11-30T14:00:00.000Z')
const GAP = WHATSAPP_OUTAGE_CONFIRMATION_GAP_MS

function check(offsetMs: number, state: WhatsAppLiveCheck['state']): WhatsAppLiveCheck {
  return { at: new Date(T0 + offsetMs), state }
}

const NONE = { downNotifiedAt: null, unreachableNotifiedAt: null } as const

describe('aviso de queda do WhatsApp (spec 346)', () => {
  test('uma leitura só nunca avisa: pede nova conferência', () => {
    for (const state of ['close', 'connecting', 'unreachable'] as const) {
      expect(decideWhatsAppOutageStep({ ...NONE, checks: [check(0, state)] })).toBe('recheck_later')
    }
  })

  test('leitura `open` descarta a suspeita quando nada foi avisado', () => {
    expect(
      decideWhatsAppOutageStep({ ...NONE, checks: [check(0, 'close'), check(GAP, 'open')] }),
    ).toBe('discard_suspicion')
    expect(decideWhatsAppOutageStep({ ...NONE, checks: [check(0, 'open')] })).toBe(
      'discard_suspicion',
    )
  })

  test('duas leituras fora do ar com o intervalo mínimo confirmam a queda', () => {
    expect(
      decideWhatsAppOutageStep({ ...NONE, checks: [check(0, 'close'), check(GAP, 'close')] }),
    ).toBe('notify_down')
    expect(
      decideWhatsAppOutageStep({
        ...NONE,
        checks: [check(0, 'connecting'), check(GAP, 'close')],
      }),
    ).toBe('notify_down')
  })

  test('duas leituras coladas, abaixo do intervalo, não confirmam', () => {
    expect(
      decideWhatsAppOutageStep({
        ...NONE,
        checks: [check(0, 'close'), check(GAP - 1, 'close')],
      }),
    ).toBe('recheck_later')
  })

  test('uma leitura `open` no meio desfaz a sequência', () => {
    expect(
      decideWhatsAppOutageStep({
        ...NONE,
        checks: [check(0, 'close'), check(GAP, 'open'), check(GAP * 2, 'close')],
      }),
    ).toBe('recheck_later')
  })

  test('queda já avisada não avisa de novo, e a volta avisa uma vez', () => {
    const notified = { downNotifiedAt: new Date(T0 + GAP), unreachableNotifiedAt: null }
    expect(
      decideWhatsAppOutageStep({
        ...notified,
        checks: [check(0, 'close'), check(GAP, 'close'), check(GAP * 2, 'close')],
      }),
    ).toBe('none')
    expect(decideWhatsAppOutageStep({ ...notified, checks: [check(GAP * 3, 'open')] })).toBe(
      'notify_back',
    )
  })

  test('Evolution sem resposta em duas leituras avisa "não consegui conferir", nunca "caiu"', () => {
    expect(
      decideWhatsAppOutageStep({
        ...NONE,
        checks: [check(0, 'unreachable'), check(GAP, 'unreachable')],
      }),
    ).toBe('notify_unreachable')
  })

  test('o aviso de "não consegui conferir" respeita o intervalo de uma hora', () => {
    const checks = [check(0, 'unreachable'), check(GAP, 'unreachable')]
    expect(
      decideWhatsAppOutageStep({
        downNotifiedAt: null,
        unreachableNotifiedAt: new Date(T0 + GAP - WHATSAPP_OUTAGE_UNREACHABLE_COOLDOWN_MS + 1),
        checks,
      }),
    ).toBe('none')
    expect(
      decideWhatsAppOutageStep({
        downNotifiedAt: null,
        unreachableNotifiedAt: new Date(T0 + GAP - WHATSAPP_OUTAGE_UNREACHABLE_COOLDOWN_MS),
        checks,
      }),
    ).toBe('notify_unreachable')
  })

  test('sem leitura nenhuma não há o que decidir', () => {
    expect(decideWhatsAppOutageStep({ ...NONE, checks: [] })).toBe('none')
  })
})

describe('causa da queda pelo que o Evolution informa (spec 346 RF5)', () => {
  test('401 com device_removed exige reconectar pelo QR', () => {
    expect(
      classifyWhatsAppDisconnection({
        reasonCode: 401,
        reasonObject: '{"error":{"data":{"attrs":{"type":"device_removed"}}}}',
      }),
    ).toBe('device_removed')
    expect(classifyWhatsAppDisconnection({ reasonCode: 401, reasonObject: null })).toBe(
      'device_removed',
    )
  })

  test('outros códigos são instabilidade, e sem informação é desconhecida', () => {
    for (const reasonCode of [408, 428, 440, 500, 515]) {
      expect(classifyWhatsAppDisconnection({ reasonCode, reasonObject: null })).toBe('unstable')
    }
    expect(classifyWhatsAppDisconnection({ reasonCode: null, reasonObject: null })).toBe('unknown')
  })

  test('o objeto da desconexão nunca vai inteiro para o aviso', () => {
    const cause = classifyWhatsAppDisconnection({
      reasonCode: 401,
      reasonObject: '{"jid":"5516999999999@s.whatsapp.net"}',
    })
    expect(['device_removed', 'unstable', 'unknown']).toContain(cause)
  })
})
