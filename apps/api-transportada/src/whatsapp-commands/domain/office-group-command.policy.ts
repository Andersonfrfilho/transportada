/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 D5 e D6: o texto do grupo do escritório, já sem a marcação do bot, vira um comando fechado. Texto livre
 * nunca muda estado (D8 da 144): o que não é comando exato é `help`. Policy pura.
 */
import {
  OFFICE_BILLING_DUE_DAYS,
  OFFICE_SHORT_CODE_ALPHABET,
  OFFICE_SHORT_CODE_LENGTH,
  type OfficeBillingDueDays,
} from './office-command.constant.js'
import { parseOfficeNumberList, type OfficeNumberListFailure } from './office-number-list.policy.js'

export type OfficeEmitInvalidReason =
  | OfficeNumberListFailure
  | 'duplicate_keyword'
  | 'invalid_emitter'
  | 'invalid_series'

export type OfficeGroupCommand =
  | Readonly<{ code: string; dueDays: OfficeBillingDueDays; kind: 'bill' }>
  | Readonly<{ code?: string; kind: 'cancel' }>
  | Readonly<{ code: string; kind: 'confirm' }>
  | Readonly<{ detail?: string; kind: 'emit_invalid'; reason: OfficeEmitInvalidReason }>
  | Readonly<{ emitterIndex?: number; kind: 'emit'; numbers: number[]; series?: string }>
  | Readonly<{ kind: 'bill_invalid_days' }>
  | Readonly<{ kind: 'confirm_without_code' }>
  | Readonly<{ kind: 'help' }>

const HELP: OfficeGroupCommand = { kind: 'help' }
const MARKS = /\p{M}/gu
const TRAILING_PUNCTUATION = /[\s.!?,;:]+$/
const SERIES_PATTERN = /^\d{1,3}$/
const EMITTER_INDEX_PATTERN = /^\d{1,2}$/
const SHORT_CODE_PATTERN = new RegExp(
  `^[${OFFICE_SHORT_CODE_ALPHABET}]{${OFFICE_SHORT_CODE_LENGTH}}$`,
)

/** Sem acento e sem pontuação final; a caixa fica, porque o detalhe devolvido ao bot é o que a pessoa digitou. */
function normalize(text: string): string[] {
  const folded = text.normalize('NFD').replace(MARKS, '').trim().replace(TRAILING_PUNCTUATION, '')
  return folded === '' ? [] : folded.split(/\s+/)
}

const keyword = (token: string | undefined): string => (token ?? '').toLowerCase()

function readCode(token: string | undefined): string | undefined {
  const code = (token ?? '').toUpperCase()
  return SHORT_CODE_PATTERN.test(code) ? code : undefined
}

function invalid(reason: OfficeEmitInvalidReason, detail?: string): OfficeGroupCommand {
  return detail === undefined
    ? { kind: 'emit_invalid', reason }
    : { detail, kind: 'emit_invalid', reason }
}

function parseEmit(tokens: readonly string[]): OfficeGroupCommand {
  const firstKeyword = tokens.findIndex((token) => ['emitente', 'serie'].includes(keyword(token)))
  const listEnd = firstKeyword === -1 ? tokens.length : firstKeyword
  const list = parseOfficeNumberList(tokens.slice(0, listEnd).join(' '))
  if (!list.ok) {
    return list.detail === undefined ? invalid(list.reason) : invalid(list.reason, list.detail)
  }

  let series: string | undefined
  let emitterIndex: number | undefined
  let index = listEnd
  while (index < tokens.length) {
    const word = keyword(tokens[index])
    const value = tokens[index + 1]
    if (word === 'serie') {
      if (series !== undefined) return invalid('duplicate_keyword', tokens[index])
      if (value === undefined || !SERIES_PATTERN.test(value)) {
        return invalid('invalid_series', value)
      }
      series = String(Number(value))
    } else if (word === 'emitente') {
      if (emitterIndex !== undefined) return invalid('duplicate_keyword', tokens[index])
      if (value === undefined || !EMITTER_INDEX_PATTERN.test(value) || Number(value) < 1) {
        return invalid('invalid_emitter', value)
      }
      emitterIndex = Number(value)
    } else {
      return invalid('invalid_token', tokens[index])
    }
    index += 2
  }
  return {
    kind: 'emit',
    numbers: list.numbers,
    ...(series === undefined ? {} : { series }),
    ...(emitterIndex === undefined ? {} : { emitterIndex }),
  }
}

function parseConfirm(tokens: readonly string[]): OfficeGroupCommand {
  if (tokens.length > 2) return HELP
  const code = readCode(tokens[1])
  return code === undefined ? { kind: 'confirm_without_code' } : { code, kind: 'confirm' }
}

function parseBill(tokens: readonly string[]): OfficeGroupCommand {
  const code = readCode(tokens[1])
  if (code === undefined) return HELP
  const optionalUnit = keyword(tokens[3]) === 'dias'
  if (tokens.length > (optionalUnit ? 4 : 3)) return HELP
  const days = Number(tokens[2])
  const valid = OFFICE_BILLING_DUE_DAYS.find((option) => option === days)
  if (valid === undefined || !/^\d+$/.test(tokens[2] ?? '')) return { kind: 'bill_invalid_days' }
  return { code, dueDays: valid, kind: 'bill' }
}

function parseCancel(tokens: readonly string[]): OfficeGroupCommand {
  if (tokens.length === 1) return { kind: 'cancel' }
  const code = readCode(tokens[1])
  return tokens.length === 2 && code !== undefined ? { code, kind: 'cancel' } : HELP
}

export function parseOfficeGroupCommand(text: string): OfficeGroupCommand {
  const tokens = normalize(text)
  switch (keyword(tokens[0])) {
    case 'emitir':
      return parseEmit(tokens.slice(1))
    case 'sim':
      return parseConfirm(tokens)
    case 'faturar':
      return parseBill(tokens)
    case 'cancelar':
      return parseCancel(tokens)
    default:
      return HELP
  }
}
