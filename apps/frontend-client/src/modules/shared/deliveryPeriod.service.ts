/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { DeliveryPeriodQuery } from './portal.types'

export type DeliveryPeriodPreset = '7' | '30' | '90' | '365' | 'custom'

export type DeliveryPeriod = Readonly<{
  from: string
  preset: DeliveryPeriodPreset
  to: string
}>

/** Mesmo teto da API (366 dias): período maior seria 400 do servidor. */
export const MAX_PERIOD_DAYS = 366
export const DEFAULT_PERIOD: DeliveryPeriod = { from: '', preset: '30', to: '' }

const DAY_MS = 86_400_000
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u

/** Dia de Brasília (`AAAA-MM-DD`), o mesmo que o servidor usa para fechar o período. */
function brasiliaDay(instant: Date): string {
  return instant.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

/** `null` quando o período personalizado está incompleto, invertido ou acima do teto. */
export function toPeriodQuery(period: DeliveryPeriod, now: Date): DeliveryPeriodQuery | null {
  if (period.preset === '30') return {}
  if (period.preset !== 'custom') {
    return { from: brasiliaDay(new Date(now.getTime() - Number(period.preset) * DAY_MS)) }
  }
  if (!DATE_PATTERN.test(period.from) || !DATE_PATTERN.test(period.to)) return null
  const days = (Date.parse(period.to) - Date.parse(period.from)) / DAY_MS + 1
  if (!(days >= 1) || days > MAX_PERIOD_DAYS) return null

  return { from: period.from, to: period.to }
}

export function periodQueryString(query: DeliveryPeriodQuery): string {
  const params = new URLSearchParams()
  if (query.from !== undefined) params.set('from', query.from)
  if (query.to !== undefined) params.set('to', query.to)

  return params.toString()
}
