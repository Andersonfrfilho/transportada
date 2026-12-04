/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 C1/C2: a aritmética pura dos recortes do relatório — motivo de devolução comparado sem acento,
 * caixa e espaço extra, valor em centavos inteiros (nunca float) e a linha "Outros" que fecha o total.
 */

export const CONTRACTOR_BREAKDOWN_ROW_LIMIT = 50
export const CONTRACTOR_TOP_RECIPIENT_LIMIT = 10
/** Dias sem nota para o cliente contar como parado, até a empresa configurar o dela (T3.1). */
export const CONTRACTOR_INACTIVE_RECIPIENT_DAYS_DEFAULT = 30
/** Textos livres distintos lidos do banco antes de normalizar; o que passa disso cai em "Outros" pelo total. */
export const CONTRACTOR_RETURN_REASON_RAW_LIMIT = 1000

const WHITESPACE_PATTERN = /\s+/gu
const COMBINING_MARK_PATTERN = /\p{M}/gu
const CENTS_PER_UNIT = 100n

export function collapseWhitespace(text: string): string {
  return text.replace(WHITESPACE_PATTERN, ' ').trim()
}

/** A chave de comparação do motivo: vazio é `''` (o portal escreve "Sem motivo informado"). */
export function normalizeReturnReasonKey(raw: string | null): string {
  if (raw === null) return ''
  return collapseWhitespace(raw).normalize('NFD').replace(COMBINING_MARK_PATTERN, '').toLowerCase()
}

export function toCents(decimal: string): bigint {
  const [whole = '0', fraction = ''] = decimal.trim().split('.')
  const isNegative = whole.startsWith('-')
  const cents =
    BigInt(whole.replace('-', '') || '0') * CENTS_PER_UNIT +
    BigInt(fraction.padEnd(2, '0').slice(0, 2) || '0')
  return isNegative ? -cents : cents
}

export function fromCents(cents: bigint): string {
  const isNegative = cents < 0n
  const absolute = isNegative ? -cents : cents
  const whole = absolute / CENTS_PER_UNIT
  const fraction = (absolute % CENTS_PER_UNIT).toString().padStart(2, '0')
  return `${isNegative ? '-' : ''}${whole}.${fraction}`
}

export function sumDecimals(values: readonly string[]): string {
  return fromCents(values.reduce((total, value) => total + toCents(value), 0n))
}

export function subtractDecimals(total: string, part: string): string {
  return fromCents(toCents(total) - toCents(part))
}

/** Uma casa decimal; `null` quando não há base (nada entregue, nada com previsão). */
export function toPercent(part: number, whole: number): number | null {
  if (whole === 0) return null
  return Math.round((part / whole) * 1000) / 10
}

/** Variação do valor contra o período anterior; `null` quando o anterior é zero (não há base). */
export function toVariationPercent(current: string, previous: string): number | null {
  const previousCents = toCents(previous)
  if (previousCents === 0n) return null
  const delta = toCents(current) - previousCents
  return Math.round((Number(delta) / Number(previousCents)) * 1000) / 10
}

export type RawReturnReasonRow = {
  readonly count: number
  readonly reason: string | null
  readonly value: string
}

export type NormalizedReturnReasonRow = {
  readonly count: number
  /** `null` é "sem motivo informado". */
  readonly reason: string | null
  readonly value: string
}

/** Junta os textos que só diferem em acento, caixa ou espaço; o rótulo é a variante mais frequente. */
export function groupReturnReasons(
  rows: readonly RawReturnReasonRow[],
): readonly NormalizedReturnReasonRow[] {
  const groups = new Map<
    string,
    { count: number; label: string; labelCount: number; value: string }
  >()
  for (const row of rows) {
    const key = normalizeReturnReasonKey(row.reason)
    const group = groups.get(key) ?? { count: 0, label: '', labelCount: 0, value: '0.00' }
    const isBestLabel = row.count > group.labelCount
    groups.set(key, {
      count: group.count + row.count,
      label: isBestLabel ? collapseWhitespace(row.reason ?? '') : group.label,
      labelCount: isBestLabel ? row.count : group.labelCount,
      value: sumDecimals([group.value, row.value]),
    })
  }

  return [...groups.entries()]
    .map(([key, group]) => ({
      count: group.count,
      reason: key === '' ? null : group.label,
      value: group.value,
    }))
    .sort((left, right) => right.count - left.count || compareReasons(left.reason, right.reason))
}

function compareReasons(left: string | null, right: string | null): number {
  return (left ?? '').localeCompare(right ?? '', 'pt-BR')
}

const REPORT_TIME_ZONE_NAME = 'America/Sao_Paulo'

/**
 * A semana ou o mês que ainda não começou e não tem valor nenhum (nem no período, nem no anterior) não vai à
 * série: ele só existia como grupo vazio da consulta, e aparecia como "07/12 · R$ 0,00" no futuro.
 * `bucket` é `AAAA-MM-DD` (semana) ou `AAAA-MM` (mês), no fuso do relatório.
 */
export function isFutureEmptyBucket(
  bucket: string,
  values: { readonly previousValue: string; readonly value: string },
  now: Date,
): boolean {
  const isZero = (amount: string) => Number(amount) === 0
  if (!isZero(values.value) || !isZero(values.previousValue)) return false
  const today = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: REPORT_TIME_ZONE_NAME,
    year: 'numeric',
  }).format(now)

  return bucket > today.slice(0, bucket.length)
}
