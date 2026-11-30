/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 346 T2: a conferência periódica do WhatsApp de uma empresa. Lê o estado **real** no Evolution, soma à lista de
 * leituras recentes e deixa a política (`whatsapp-outage.policy.ts`) dizer se avisa. O aviso sai antes de a decisão ser
 * gravada: se o envio falhar, a próxima conferência tenta de novo em vez de dar a queda por avisada.
 */
import {
  classifyWhatsAppDisconnection,
  decideWhatsAppOutageStep,
  type WhatsAppDisconnectionCause,
  type WhatsAppLiveCheck,
  type WhatsAppOutageStep,
} from '../domain/whatsapp-outage.policy.js'

/** Quantas leituras recentes o estado guarda: o bastante para confirmar, sem crescer sem fim. */
export const WHATSAPP_OUTAGE_CHECKS_KEPT = 6

export type WhatsAppOutageState = {
  readonly cause: WhatsAppDisconnectionCause | null
  readonly checks: readonly WhatsAppLiveCheck[]
  readonly downNotifiedAt: Date | null
  readonly outageStartedAt: Date | null
  readonly unreachableNotifiedAt: Date | null
}

export const EMPTY_WHATSAPP_OUTAGE_STATE: WhatsAppOutageState = {
  cause: null,
  checks: [],
  downNotifiedAt: null,
  outageStartedAt: null,
  unreachableNotifiedAt: null,
}

export type WhatsAppOutageStatePort = {
  read(input: { readonly companyId: string }): Promise<WhatsAppOutageState>
  save(input: { readonly companyId: string; readonly state: WhatsAppOutageState }): Promise<void>
}

export type WhatsAppOutageProbePort = {
  /** O estado ao vivo no Evolution; `null` se a empresa não tem Evolution ativo (nada a conferir). Lança se não responder. */
  readState(input: { readonly companyId: string }): Promise<'close' | 'connecting' | 'open' | null>
  /** Código e objeto da última desconexão que o Evolution informa; falha vira `null`. */
  readDisconnection(input: {
    readonly companyId: string
  }): Promise<{ readonly reasonCode: null | number; readonly reasonObject: null | string } | null>
}

export type WhatsAppOutageNotifierPort = {
  notifyBack(input: {
    readonly companyId: string
    readonly outageStartedAt: Date | null
  }): Promise<void>
  notifyDown(input: {
    readonly cause: WhatsAppDisconnectionCause
    readonly companyId: string
    readonly since: Date
  }): Promise<void>
  notifyUnreachable(input: { readonly companyId: string }): Promise<void>
}

export type WhatsAppOutageCheckService = {
  check(input: { readonly companyId: string }): Promise<WhatsAppOutageStep | 'not_configured'>
}

export function createWhatsAppOutageCheckService(dependencies: {
  readonly notifier: WhatsAppOutageNotifierPort
  readonly now: () => Date
  readonly probe: WhatsAppOutageProbePort
  readonly state: WhatsAppOutageStatePort
}): WhatsAppOutageCheckService {
  const { notifier, probe, state: store } = dependencies

  return {
    async check({ companyId }) {
      const now = dependencies.now()
      let live: WhatsAppLiveCheck['state']
      try {
        const read = await probe.readState({ companyId })
        if (read === null) return 'not_configured'
        live = read
      } catch {
        live = 'unreachable'
      }

      const previous = await store.read({ companyId })
      const checks = [...previous.checks, { at: now, state: live }].slice(
        -WHATSAPP_OUTAGE_CHECKS_KEPT,
      )
      const step = decideWhatsAppOutageStep({
        checks,
        downNotifiedAt: previous.downNotifiedAt,
        unreachableNotifiedAt: previous.unreachableNotifiedAt,
      })

      let next: WhatsAppOutageState = { ...previous, checks }
      if (step === 'discard_suspicion') {
        next = { ...EMPTY_WHATSAPP_OUTAGE_STATE, checks: [{ at: now, state: live }] }
      } else if (step === 'notify_back') {
        await notifier.notifyBack({ companyId, outageStartedAt: previous.outageStartedAt })
        next = { ...EMPTY_WHATSAPP_OUTAGE_STATE, checks: [{ at: now, state: live }] }
      } else if (step === 'notify_down') {
        const disconnection = await probe.readDisconnection({ companyId }).catch(() => null)
        const cause = classifyWhatsAppDisconnection(
          disconnection ?? { reasonCode: null, reasonObject: null },
        )
        const since = firstOutageCheck(checks)?.at ?? now
        await notifier.notifyDown({ cause, companyId, since })
        next = { ...next, cause, downNotifiedAt: now, outageStartedAt: since }
      } else if (step === 'notify_unreachable') {
        await notifier.notifyUnreachable({ companyId })
        next = { ...next, unreachableNotifiedAt: now }
      }

      await store.save({ companyId, state: next })
      return step
    },
  }
}

function firstOutageCheck(checks: readonly WhatsAppLiveCheck[]): WhatsAppLiveCheck | undefined {
  let first: WhatsAppLiveCheck | undefined
  for (let index = checks.length - 1; index >= 0; index -= 1) {
    const entry = checks[index]
    if (entry === undefined || entry.state === 'open') break
    first = entry
  }
  return first
}
