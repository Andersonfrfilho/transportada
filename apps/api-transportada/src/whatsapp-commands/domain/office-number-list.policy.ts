/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 D4: a lista de números que o escritório digita no grupo — números (`1601`), faixas (`1520-1540`) e
 * separadores (vírgula, espaço, quebra de linha, ponto e vírgula) — vira uma lista de `nNF` sem duplicata, na ordem em
 * que apareceram. Policy pura: o que não se entende volta como erro para o bot mostrar, nunca é adivinhado.
 */
import { OFFICE_COMMAND_MAX_NUMBERS } from './office-command.constant.js'
import { parseDocumentNumber } from './document-selection.policy.js'

export type OfficeNumberListFailure =
  | 'empty'
  | 'invalid_token'
  | 'inverted_range'
  | 'range_too_large'
  | 'too_many'

export type OfficeNumberListResult =
  | Readonly<{ numbers: number[]; ok: true }>
  | Readonly<{ detail?: string; ok: false; reason: OfficeNumberListFailure }>

const SEPARATORS = /[,;\s]+/
/** Hífen, en dash, em dash e sinal de menos: o celular troca um pelo outro. */
const DASHES = /[‐-―−]/g
const SPACED_HYPHEN = /(?<=\d)\s*-\s*(?=\d)/g
const RANGE_PATTERN = /^(\d+)-(\d+)$/

function fail(
  reason: OfficeNumberListFailure,
  detail?: string,
): Extract<OfficeNumberListResult, { ok: false }> {
  return detail === undefined ? { ok: false, reason } : { detail, ok: false, reason }
}

export function parseOfficeNumberList(text: string): OfficeNumberListResult {
  const tokens = text
    .replace(DASHES, '-')
    .replace(SPACED_HYPHEN, '-')
    .split(SEPARATORS)
    .filter((token) => token !== '')
  if (tokens.length === 0) return fail('empty')

  const seen = new Set<number>()
  const numbers: number[] = []
  const add = (value: number): boolean => {
    if (seen.has(value)) return true
    if (seen.size >= OFFICE_COMMAND_MAX_NUMBERS) return false
    seen.add(value)
    numbers.push(value)
    return true
  }

  for (const token of tokens) {
    const range = RANGE_PATTERN.exec(token)
    if (range === null) {
      const value = parseDocumentNumber(token)
      if (value === undefined) return fail('invalid_token', token)
      if (!add(value)) return fail('too_many')
      continue
    }
    const first = parseDocumentNumber(range[1]!)
    const last = parseDocumentNumber(range[2]!)
    if (first === undefined || last === undefined) return fail('invalid_token', token)
    if (first > last) return fail('inverted_range', token)
    if (last - first + 1 > OFFICE_COMMAND_MAX_NUMBERS) return fail('range_too_large', token)
    for (let value = first; value <= last; value += 1) {
      if (!add(value)) return fail('too_many')
    }
  }
  return { numbers, ok: true }
}
