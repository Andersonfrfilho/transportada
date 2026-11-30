/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 346 T2: a conferência periódica usa só o que o Evolution diz agora, avisa uma vez por queda e, se o envio
 * falhar, não dá a queda por avisada.
 */
import { describe, expect, test } from 'bun:test'

import {
  createWhatsAppOutageCheckService,
  EMPTY_WHATSAPP_OUTAGE_STATE,
  type WhatsAppOutageState,
} from '../../src/whatsapp/application/whatsapp-outage-check.service.js'
import { WHATSAPP_OUTAGE_CONFIRMATION_GAP_MS } from '../../src/whatsapp/domain/whatsapp-outage.policy.js'

const COMPANY = '00000000-0000-4000-8000-000000000001'
const T0 = Date.parse('2026-11-30T14:00:00.000Z')
const GAP = WHATSAPP_OUTAGE_CONFIRMATION_GAP_MS

type Live = 'close' | 'connecting' | 'open' | 'throw' | null

function createFixture(input: { readonly failNotify?: boolean } = {}) {
  let clock = T0
  let live: Live = 'open'
  let stored: WhatsAppOutageState = EMPTY_WHATSAPP_OUTAGE_STATE
  const sent: string[] = []
  const service = createWhatsAppOutageCheckService({
    notifier: {
      async notifyBack() {
        if (input.failNotify) throw new Error('queue down')
        sent.push('back')
      },
      async notifyDown({ cause }) {
        if (input.failNotify) throw new Error('queue down')
        sent.push(`down:${cause}`)
      },
      async notifyUnreachable() {
        if (input.failNotify) throw new Error('queue down')
        sent.push('unreachable')
      },
    },
    now: () => new Date(clock),
    probe: {
      async readDisconnection() {
        return { reasonCode: 401, reasonObject: '{"attrs":{"type":"device_removed"}}' }
      },
      async readState() {
        if (live === 'throw') throw new Error('evolution mudo')
        return live
      },
    },
    state: {
      async read() {
        return stored
      },
      async save({ state }) {
        stored = state
      },
    },
  })
  return {
    advance(ms: number) {
      clock += ms
    },
    check: () => service.check({ companyId: COMPANY }),
    sent,
    set(value: Live) {
      live = value
    },
    stored: () => stored,
  }
}

describe('conferência do WhatsApp (spec 346 T2)', () => {
  test('empresa sem Evolution ativo não tem o que conferir', async () => {
    const fixture = createFixture()
    fixture.set(null)
    expect(await fixture.check()).toBe('not_configured')
    expect(fixture.sent).toEqual([])
  })

  test('uma leitura `close` só pede nova conferência; a segunda confirma e avisa com a causa', async () => {
    const fixture = createFixture()
    fixture.set('close')
    expect(await fixture.check()).toBe('recheck_later')
    expect(fixture.sent).toEqual([])
    fixture.advance(GAP)
    expect(await fixture.check()).toBe('notify_down')
    expect(fixture.sent).toEqual(['down:device_removed'])
    expect(fixture.stored().downNotifiedAt).not.toBeNull()
    expect(fixture.stored().outageStartedAt?.getTime()).toBe(T0)
  })

  test('a mesma queda não é avisada duas vezes', async () => {
    const fixture = createFixture()
    fixture.set('close')
    await fixture.check()
    fixture.advance(GAP)
    await fixture.check()
    fixture.advance(GAP)
    expect(await fixture.check()).toBe('none')
    expect(fixture.sent).toEqual(['down:device_removed'])
  })

  test('um tropeço que volta a `open` não avisa ninguém', async () => {
    const fixture = createFixture()
    fixture.set('close')
    await fixture.check()
    fixture.advance(GAP)
    fixture.set('open')
    expect(await fixture.check()).toBe('discard_suspicion')
    expect(fixture.sent).toEqual([])
  })

  test('a volta depois de uma queda avisada avisa uma vez e zera o estado', async () => {
    const fixture = createFixture()
    fixture.set('close')
    await fixture.check()
    fixture.advance(GAP)
    await fixture.check()
    fixture.advance(GAP)
    fixture.set('open')
    expect(await fixture.check()).toBe('notify_back')
    expect(fixture.stored().downNotifiedAt).toBeNull()
    fixture.advance(GAP)
    expect(await fixture.check()).toBe('discard_suspicion')
    expect(fixture.sent).toEqual(['down:device_removed', 'back'])
  })

  test('Evolution mudo vira "não consegui conferir", nunca queda', async () => {
    const fixture = createFixture()
    fixture.set('throw')
    expect(await fixture.check()).toBe('recheck_later')
    fixture.advance(GAP)
    expect(await fixture.check()).toBe('notify_unreachable')
    expect(fixture.sent).toEqual(['unreachable'])
  })

  test('se o envio falhar, a queda não fica marcada como avisada', async () => {
    const fixture = createFixture({ failNotify: true })
    fixture.set('close')
    await fixture.check()
    fixture.advance(GAP)
    await expect(fixture.check()).rejects.toThrow('queue down')
    expect(fixture.stored().downNotifiedAt).toBeNull()
  })

  test('guarda só as leituras mais recentes', async () => {
    const fixture = createFixture()
    fixture.set('close')
    for (let index = 0; index < 20; index += 1) {
      await fixture.check()
      fixture.advance(GAP)
    }
    expect(fixture.stored().checks.length).toBeLessThanOrEqual(6)
  })
})
