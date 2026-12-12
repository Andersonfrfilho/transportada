/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.7 (D4–D6) — os textos do bot no grupo do escritório. Funções puras: recebem o resultado tipado da prévia
 * (T3.5), da confirmação (T3.6) ou do comando mal formado (T3.3) e devolvem uma mensagem só. `mentionRequester` diz se
 * o despachante (T3.8) marca quem pediu; o telefone nunca entra no texto. Dado de terceiro (nome do emitente, motivo da
 * SEFAZ, trecho digitado) perde marcadores, jid e número comprido e é cortado (`cleanThirdParty`). Passou de
 * `OFFICE_SPEECH_MAX_CHARS`, a lista corta e diz "e mais K"; nunca vira duas mensagens.
 *
 * Os tipos `OfficeGroupSettlementInput`, `OfficeGroupBilledInput` e `OfficeGroupBillingRefusal` são da Fase 4 (T4.1–T4.3)
 * e não dependem de código que ainda não existe: a liquidação e a fatura só precisam preencher estes dados simples.
 */
import type { OfficeGroupBillingOutcome } from '../application/office-group-billing.use-case.js'
import type { OfficeGroupConfirmOutcome } from '../application/office-group-confirm.use-case.js'
import type {
  OfficeGroupPreviewOutcome,
  OfficeGroupPreviewOutside,
} from '../application/office-group-preview.use-case.js'
import { formatBrazilianAmount } from '../../trips/domain/occurrence-amount.policy.js'
import { OFFICE_COMMAND_MAX_NUMBERS } from './office-command.constant.js'
import type { OfficeEmitInvalidReason, OfficeGroupCommand } from './office-group-command.policy.js'
import {
  OFFICE_BILLING_OFFER_HOURS,
  OFFICE_SPEECH,
  OFFICE_SPEECH_DETAIL_MAX,
  OFFICE_SPEECH_EMITTERS_SHOWN,
  OFFICE_SPEECH_ITEMS_SHOWN,
  OFFICE_SPEECH_LIMIT_STEPS,
  OFFICE_SPEECH_MAX_CHARS,
  OFFICE_SPEECH_NAME_MAX,
  OFFICE_SPEECH_REASON_MAX,
} from './office-group-speech.constant.js'
import { interpolateBotSpeech } from './whatsapp-bot-speech.policy.js'
import { ISSUANCE_PREVIEW_TTL_MINUTES } from './whatsapp-issuance-flow.constant.js'
import {
  ISSUANCE_BLOCK_REASON_LABELS,
  ISSUANCE_NO_PROFILE_LABELS,
  ISSUANCE_UNKNOWN_REASON_LABEL,
} from './whatsapp-issuance-labels.constant.js'
import type { IssuanceVolumetry } from './issuance-volumetry.policy.js'

export type OfficeGroupSpeech = Readonly<{ mentionRequester: boolean; text: string }>

/** Resumo da liquidação do pedido (T4.2): `number` é o número da NF; `reason` vem da SEFAZ e pode ser vazio. */
export type OfficeGroupSettlementInput = Readonly<{
  authorized: number
  /** Presente só quando há CT-e autorizado e a oferta de 24 h foi gravada (`code` é o código curto do pedido). */
  billingOffer?: Readonly<{ code: string }> | undefined
  pending: number
  rejected: readonly Readonly<{ number: string; reason: string }>[]
}>

/** Resultado da fatura (T4.3): `amountCents` em centavos (bigint, sem float); `dueDate` ISO `YYYY-MM-DD`. */
export type OfficeGroupBilledInput = Readonly<{
  invoices: readonly Readonly<{
    amountCents: bigint
    dueDate: string
    number: string
    takerName: string
  }>[]
}>

export type OfficeGroupBillingRefusal = 'already_billed' | 'forbidden' | 'offer_expired'

export type OfficeGroupCommandHint = Extract<
  OfficeGroupCommand,
  { kind: 'bill_invalid_days' | 'confirm_without_code' | 'emit_invalid' | 'help' }
>

const MARKERS = /[*_~`+]/g
const LONG_DIGITS = /\d{9,}/g
const BLANKS = /\s+/g
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

const say = (key: keyof typeof OFFICE_SPEECH, params?: Record<string, string | number>): string =>
  interpolateBotSpeech(OFFICE_SPEECH[key], params)
const reply = (text: string): OfficeGroupSpeech => ({ mentionRequester: true, text })
const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many)

/** Dado de terceiro no texto: sem marcador de formatação, sem jid, sem número comprido (telefone, CNPJ, chave) e cortado. */
function cleanThirdParty(value: string, max: number): string {
  const cleaned = value
    .split(BLANKS)
    .filter((token) => !token.includes('@'))
    .join(' ')
    .replaceAll(MARKERS, '')
    .replaceAll(LONG_DIGITS, '…')
    .replaceAll(BLANKS, ' ')
    .trim()
  return cleaned.length > max ? `${cleaned.slice(0, max - 1).trimEnd()}…` : cleaned
}

function listNumbers(items: readonly (number | string)[], limit: number): string {
  if (limit === 0) return `${items.length} ${plural(items.length, 'nota', 'notas')}`
  const shown = items.slice(0, limit).join(', ')
  const rest = items.length - limit
  return rest > 0 ? `${shown} e mais ${rest}` : shown
}

/** Tenta os cortes da lista, do maior ao menor; sem caber nem sem números, o `collapsed` troca as listas por contagem. */
function fit(build: (limit: number, collapsed: boolean) => string): string {
  for (const limit of OFFICE_SPEECH_LIMIT_STEPS) {
    const text = build(limit, false)
    if (text.length <= OFFICE_SPEECH_MAX_CHARS) return text
  }
  return build(0, true)
}

function reasonGroups(
  header: string,
  groups: IssuanceVolumetry['blocked'],
  label: (reason: string) => string,
  limit: number,
): string[] {
  if (groups.length === 0) return []
  return [
    header,
    ...groups.map((group) => `• ${label(group.reason)}: ${listNumbers(group.numbers, limit)}`),
  ]
}

const labelBlocked = (reason: string): string =>
  ISSUANCE_BLOCK_REASON_LABELS[reason] ?? ISSUANCE_UNKNOWN_REASON_LABEL
const labelNoProfile = (reason: string): string =>
  ISSUANCE_NO_PROFILE_LABELS[reason as keyof typeof ISSUANCE_NO_PROFILE_LABELS] ??
  ISSUANCE_UNKNOWN_REASON_LABEL

function collapsedGroup(header: string, count: number): string[] {
  return [header, say('previewBlockedCollapsed', { count, noun: plural(count, 'nota', 'notas') })]
}

function describeBuckets(
  volumetry: IssuanceVolumetry,
  outside: OfficeGroupPreviewOutside,
  limit: number,
  collapsed: boolean,
): string[] {
  const lines: string[] = []
  if (collapsed) {
    if (volumetry.blocked.length > 0) {
      lines.push(...collapsedGroup(OFFICE_SPEECH.previewBlockedHeader, volumetry.blockedCount))
    }
    if (volumetry.noProfile.length > 0) {
      lines.push(...collapsedGroup(OFFICE_SPEECH.previewNoProfileHeader, volumetry.noProfileCount))
    }
  } else {
    lines.push(
      ...reasonGroups(OFFICE_SPEECH.previewBlockedHeader, volumetry.blocked, labelBlocked, limit),
      ...reasonGroups(
        OFFICE_SPEECH.previewNoProfileHeader,
        volumetry.noProfile,
        labelNoProfile,
        limit,
      ),
    )
  }
  const away: string[] = []
  if (outside.nfse.length > 0) {
    away.push(
      say('outsideNfse', {
        numbers: listNumbers(
          outside.nfse.map((n) => n.number),
          limit,
        ),
      }),
    )
  }
  if (outside.notFound.length > 0) {
    away.push(say('outsideNotFound', { numbers: listNumbers(outside.notFound, limit) }))
  }
  if (outside.alreadyIssued.length > 0) {
    away.push(say('outsideAlreadyIssued', { numbers: listNumbers(outside.alreadyIssued, limit) }))
  }
  if (outside.ambiguous.length > 0) {
    away.push(
      say('outsideAmbiguous', {
        numbers: listNumbers(
          outside.ambiguous.map((item) => item.number),
          limit,
        ),
      }),
    )
  }
  if (away.length > 0) lines.push(OFFICE_SPEECH.outsideHeader, ...away)
  return lines
}

function speakPreview(
  outcome: Extract<OfficeGroupPreviewOutcome, { kind: 'preview' }>,
): OfficeGroupSpeech {
  const text = fit((limit, collapsed) =>
    [
      OFFICE_SPEECH.previewTitle,
      say('previewCte', { count: outcome.volumetry.cte }),
      ...describeBuckets(outcome.volumetry, outcome.outside, limit, collapsed),
      '',
      say('previewOrder', { code: outcome.shortCode }),
      say('previewNext', { code: outcome.shortCode, minutes: ISSUANCE_PREVIEW_TTL_MINUTES }),
    ].join('\n'),
  )
  return reply(text)
}

function speakNeedsEmitter(
  outcome: Extract<OfficeGroupPreviewOutcome, { kind: 'needs_emitter' }>,
): OfficeGroupSpeech {
  const shown = outcome.emitters.slice(0, OFFICE_SPEECH_EMITTERS_SHOWN)
  const rest = outcome.emitters.length - shown.length
  const lines = shown.map((emitter) =>
    say('emitterLine', {
      index: emitter.index,
      last4: cleanThirdParty(emitter.taxIdLast4, 4),
      name:
        cleanThirdParty(emitter.name, OFFICE_SPEECH_NAME_MAX) || OFFICE_SPEECH.emitterNameFallback,
    }),
  )
  const single = outcome.ambiguous.length === 1
  return reply(
    [
      single ? OFFICE_SPEECH.needsEmitterSingular : OFFICE_SPEECH.needsEmitterPlural,
      say('needsEmitterNumbers', {
        numbers: listNumbers(
          outcome.ambiguous.map((item) => item.number),
          OFFICE_SPEECH_ITEMS_SHOWN,
        ),
      }),
      ...lines,
      ...(rest > 0 ? [say('moreItems', { rest })] : []),
      OFFICE_SPEECH.needsEmitterNext,
    ].join('\n'),
  )
}

export function speakOfficeGroupPreview(outcome: OfficeGroupPreviewOutcome): OfficeGroupSpeech {
  switch (outcome.kind) {
    case 'preview':
      return speakPreview(outcome)
    case 'needs_emitter':
      return speakNeedsEmitter(outcome)
    case 'nothing_to_issue':
      return reply(
        fit((limit, collapsed) =>
          [
            OFFICE_SPEECH.nothingToIssueTitle,
            ...describeBuckets(outcome.volumetry, outcome.outside, limit, collapsed),
            OFFICE_SPEECH.nothingToIssueNext,
          ].join('\n'),
        ),
      )
    case 'invalid_emitter_index': {
      const count = outcome.emitterCount
      const detail =
        count <= 0
          ? OFFICE_SPEECH.emitterIndexNone
          : count === 1
            ? OFFICE_SPEECH.emitterIndexOne
            : say('emitterIndexRange', { count })
      return reply(
        [OFFICE_SPEECH.emitterIndexTitle, detail, OFFICE_SPEECH.emitterIndexNext].join('\n'),
      )
    }
    case 'responsible_invalid':
      return reply(OFFICE_SPEECH.responsibleInvalid)
  }
}

function speakConfirmed(
  outcome: Extract<OfficeGroupConfirmOutcome, { kind: 'confirmed' }>,
): OfficeGroupSpeech {
  if (outcome.issued === 0) return reply(OFFICE_SPEECH.confirmedNothing)
  const failed = outcome.failures.length
  if (failed === 0) return reply(OFFICE_SPEECH.confirmed)
  return reply(
    [
      OFFICE_SPEECH.confirmed,
      say('confirmedFailures', {
        count: failed,
        noun: plural(failed, 'documento não saiu', 'documentos não saíram'),
      }),
    ].join('\n'),
  )
}

export function speakOfficeGroupConfirm(outcome: OfficeGroupConfirmOutcome): OfficeGroupSpeech {
  switch (outcome.kind) {
    case 'confirmed':
      return speakConfirmed(outcome)
    case 'already_confirmed':
      return reply(OFFICE_SPEECH.alreadyConfirmed)
    case 'changed':
      return reply(OFFICE_SPEECH.superseded)
    case 'code_not_found':
      return reply(OFFICE_SPEECH.codeNotFound)
    case 'expired':
      return reply(say('expired', { minutes: ISSUANCE_PREVIEW_TTL_MINUTES }))
    case 'group_disabled':
      return reply(OFFICE_SPEECH.groupDisabled)
    case 'in_progress':
      return reply(OFFICE_SPEECH.inProgress)
    case 'not_requester':
      return reply(OFFICE_SPEECH.notRequester)
    case 'responsible_changed':
      return reply(OFFICE_SPEECH.responsibleChanged)
    case 'responsible_invalid':
      return reply(OFFICE_SPEECH.responsibleInvalid)
  }
}

function speakEmitInvalid(reason: OfficeEmitInvalidReason, rawDetail: string | undefined): string {
  const detail = cleanThirdParty(rawDetail ?? '', OFFICE_SPEECH_DETAIL_MAX)
  const withDetail = (
    key: keyof typeof OFFICE_SPEECH,
    fallback: keyof typeof OFFICE_SPEECH,
  ): string =>
    detail === ''
      ? say(fallback, { max: OFFICE_COMMAND_MAX_NUMBERS })
      : say(key, { detail, max: OFFICE_COMMAND_MAX_NUMBERS })
  switch (reason) {
    case 'empty':
      return OFFICE_SPEECH.invalidEmpty
    case 'invalid_token':
      return withDetail('invalidToken', 'invalidTokenNoDetail')
    case 'inverted_range':
      return withDetail('invalidInverted', 'invalidInvertedNoDetail')
    case 'range_too_large':
      return withDetail('invalidRangeTooLarge', 'invalidRangeTooLargeNoDetail')
    case 'too_many':
      return say('invalidTooMany', { max: OFFICE_COMMAND_MAX_NUMBERS })
    case 'duplicate_keyword':
      return withDetail('invalidDuplicate', 'invalidDuplicateNoDetail')
    case 'invalid_emitter':
      return withDetail('invalidEmitter', 'invalidEmitterNoDetail')
    case 'invalid_series':
      return withDetail('invalidSeries', 'invalidSeriesNoDetail')
  }
}

/** A ajuda não marca ninguém (texto solto no grupo); os demais são resposta a um comando de quem pediu. */
export function speakOfficeGroupCommandHint(command: OfficeGroupCommandHint): OfficeGroupSpeech {
  switch (command.kind) {
    case 'help':
      return { mentionRequester: false, text: OFFICE_SPEECH.help }
    case 'confirm_without_code':
      return reply(OFFICE_SPEECH.confirmWithoutCode)
    case 'bill_invalid_days':
      return reply(OFFICE_SPEECH.billInvalidDays)
    case 'emit_invalid':
      return reply(speakEmitInvalid(command.reason, command.detail))
  }
}

export function speakOfficeGroupCancel(cancelled: boolean): OfficeGroupSpeech {
  return reply(cancelled ? OFFICE_SPEECH.cancelled : OFFICE_SPEECH.nothingToCancel)
}

/** Fala fixa da falha inesperada: nunca carrega a mensagem do erro (a do Drizzle leva telefone e jid). */
export function speakOfficeGroupProcessingFailed(): OfficeGroupSpeech {
  return reply(OFFICE_SPEECH.processingFailed)
}

export function speakOfficeGroupRateLimited(): OfficeGroupSpeech {
  return reply(OFFICE_SPEECH.rateLimited)
}

function limited<T>(items: readonly T[], line: (item: T) => string): string[] {
  const shown = items.slice(0, OFFICE_SPEECH_ITEMS_SHOWN).map(line)
  const rest = items.length - shown.length
  return rest > 0 ? [...shown, say('moreItems', { rest })] : shown
}

export function speakOfficeGroupSettlement(input: OfficeGroupSettlementInput): OfficeGroupSpeech {
  const { authorized, pending, rejected } = input
  const offer = authorized > 0 ? input.billingOffer : undefined
  const lines = [
    OFFICE_SPEECH.settlementTitle,
    authorized > 0
      ? say('settlementAuthorized', {
          count: authorized,
          noun: plural(authorized, 'autorizado', 'autorizados'),
        })
      : OFFICE_SPEECH.settlementNoneAuthorized,
  ]
  if (rejected.length > 0) {
    lines.push(
      say('settlementRejected', {
        count: rejected.length,
        noun: plural(rejected.length, 'rejeitado', 'rejeitados'),
      }),
      ...limited(rejected, (item) =>
        say('settlementRejectedLine', {
          number: cleanThirdParty(item.number, OFFICE_SPEECH_NAME_MAX),
          reason:
            cleanThirdParty(item.reason, OFFICE_SPEECH_REASON_MAX) ||
            OFFICE_SPEECH.settlementReasonFallback,
        }),
      ),
    )
  }
  if (pending > 0) {
    lines.push(
      say('settlementPending', { count: pending, noun: plural(pending, 'pendente', 'pendentes') }),
    )
  }
  lines.push('')
  if (offer !== undefined) {
    lines.push(
      authorized === 1
        ? OFFICE_SPEECH.settlementOfferOne
        : say('settlementOffer', { count: authorized }),
      say('settlementOfferNext', { code: offer.code, hours: OFFICE_BILLING_OFFER_HOURS }),
    )
  } else {
    lines.push(
      authorized > 0 ? OFFICE_SPEECH.settlementNextNoBilling : OFFICE_SPEECH.settlementNextNothing,
    )
  }
  return reply(lines.join('\n'))
}

function formatDueDate(dueDate: string): string {
  const match = ISO_DATE.exec(dueDate)
  return match === null
    ? cleanThirdParty(dueDate, OFFICE_SPEECH_DETAIL_MAX)
    : `${match[3]}/${match[2]}/${match[1]}`
}

export function speakOfficeGroupBilled(input: OfficeGroupBilledInput): OfficeGroupSpeech {
  return reply(
    [
      OFFICE_SPEECH.billedHeader,
      ...limited(input.invoices, (invoice) =>
        say('billedInvoice', {
          amount: formatBrazilianAmount(invoice.amountCents),
          dueDate: formatDueDate(invoice.dueDate),
          number: cleanThirdParty(invoice.number, OFFICE_SPEECH_NAME_MAX),
          taker: cleanThirdParty(invoice.takerName, OFFICE_SPEECH_NAME_MAX),
        }),
      ),
      OFFICE_SPEECH.billedNext,
    ].join('\n'),
  )
}

export function speakOfficeGroupBillingRefusal(kind: OfficeGroupBillingRefusal): OfficeGroupSpeech {
  switch (kind) {
    case 'already_billed':
      return reply(OFFICE_SPEECH.alreadyBilled)
    case 'forbidden':
      return reply(OFFICE_SPEECH.billingForbidden)
    case 'offer_expired':
      return reply(OFFICE_SPEECH.billingOfferExpired)
  }
}

/** O resultado do `faturar` (T4.3): as recusas de conferência reaproveitam a fala do `sim`; o que é da fatura é daqui. */
export function speakOfficeGroupBill(outcome: OfficeGroupBillingOutcome): OfficeGroupSpeech {
  switch (outcome.kind) {
    case 'billed':
      return speakOfficeGroupBilled(outcome)
    case 'already_billed':
      return speakOfficeGroupBillingRefusal('already_billed')
    case 'offer_expired':
      return speakOfficeGroupBillingRefusal('offer_expired')
    case 'no_billing_permission':
      return speakOfficeGroupBillingRefusal('forbidden')
    case 'partial': {
      const billed = speakOfficeGroupBilled(outcome)
      const lines = billed.text.split('\n')
      const warning = say('billedFailures', {
        count: outcome.failed,
        noun: plural(outcome.failed, 'tomador não foi faturado', 'tomadores não foram faturados'),
      })
      // O aviso entra antes do "próximo passo", que fecha a mensagem.
      return reply([...lines.slice(0, -1), warning, ...lines.slice(-1)].join('\n'))
    }
    case 'failed':
      return reply(OFFICE_SPEECH.billingFailed)
    case 'code_not_found':
    case 'group_disabled':
    case 'not_requester':
    case 'responsible_changed':
      return speakOfficeGroupConfirm(outcome)
  }
}
