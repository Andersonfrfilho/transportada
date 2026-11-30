/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 346: quando avisar que o WhatsApp caiu. Nenhum aviso sai de um sinal só (webhook `close`, silêncio,
 * `connecting` repetido): o sinal abre uma suspeita, e quem decide é a leitura ao vivo do Evolution, duas vezes, com
 * intervalo. Sem rede e sem banco — quem lê o Evolution e grava o estado é o serviço que usa esta política.
 */

/** Intervalo mínimo entre as duas leituras que confirmam a queda (1 minuto). */
export const WHATSAPP_OUTAGE_CONFIRMATION_GAP_MS = 60_000
/** "Não consegui conferir o WhatsApp" é outro problema e sai no máximo uma vez por hora. */
export const WHATSAPP_OUTAGE_UNREACHABLE_COOLDOWN_MS = 3_600_000

export type WhatsAppLiveCheck = {
  readonly at: Date
  /** `unreachable`: o Evolution não respondeu — não se sabe se o WhatsApp caiu. */
  readonly state: 'close' | 'connecting' | 'open' | 'unreachable'
}

export type WhatsAppOutageStep =
  | 'discard_suspicion'
  | 'none'
  | 'notify_back'
  | 'notify_down'
  | 'notify_unreachable'
  | 'recheck_later'

export type DecideWhatsAppOutageStepInput = {
  /** Leituras ao vivo em ordem cronológica. */
  readonly checks: readonly WhatsAppLiveCheck[]
  /** Quando o aviso de queda da queda atual saiu; `null` se ainda não saiu. */
  readonly downNotifiedAt: Date | null
  readonly unreachableNotifiedAt: Date | null
}

export function decideWhatsAppOutageStep(input: DecideWhatsAppOutageStepInput): WhatsAppOutageStep {
  const latest = input.checks.at(-1)
  if (latest === undefined) return 'none'

  if (latest.state === 'open') {
    return input.downNotifiedAt === null ? 'discard_suspicion' : 'notify_back'
  }

  // Sequência final de leituras do mesmo tipo de problema: uma `open` no meio a desfaz.
  const isUnreachable = latest.state === 'unreachable'
  const sequence: WhatsAppLiveCheck[] = []
  for (let index = input.checks.length - 1; index >= 0; index -= 1) {
    const entry = input.checks[index]
    if (entry === undefined || entry.state === 'open') break
    if ((entry.state === 'unreachable') !== isUnreachable) break
    sequence.unshift(entry)
  }

  const first = sequence[0]
  const confirmed =
    first !== undefined &&
    sequence.length >= 2 &&
    latest.at.getTime() - first.at.getTime() >= WHATSAPP_OUTAGE_CONFIRMATION_GAP_MS
  if (!confirmed) return 'recheck_later'

  if (isUnreachable) {
    const last = input.unreachableNotifiedAt
    return last !== null &&
      latest.at.getTime() - last.getTime() < WHATSAPP_OUTAGE_UNREACHABLE_COOLDOWN_MS
      ? 'none'
      : 'notify_unreachable'
  }
  return input.downNotifiedAt === null ? 'notify_down' : 'none'
}

export type WhatsAppDisconnectionCause = 'device_removed' | 'unknown' | 'unstable'

/**
 * A causa pelo que o Evolution já informa (`disconnectionReasonCode`/`disconnectionObject`): 401 é o aparelho removido
 * dos aparelhos vinculados, e só o QR resolve. Qualquer outro código é tratado como instabilidade. O objeto bruto nunca
 * entra no aviso: pode trazer o número.
 */
export function classifyWhatsAppDisconnection(input: {
  readonly reasonCode: null | number
  readonly reasonObject: null | string
}): WhatsAppDisconnectionCause {
  if (input.reasonCode === 401 || input.reasonObject?.includes('device_removed') === true) {
    return 'device_removed'
  }
  return input.reasonCode === null ? 'unknown' : 'unstable'
}
