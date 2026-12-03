/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1: o período dito na pergunta, em dias civis de Brasília (o mesmo fuso de
 * `contractor-delivery-period.policy.ts`). `from` inclusivo, `until` exclusivo e **não cortado em `now`**: "hoje"
 * vai até a meia-noite, porque "o que chega hoje" olha a previsão do resto do dia. Quem responde corta se precisar.
 */
import { ASSISTANT_MONTHS } from './assistant.constant.js'
import type { AssistantPeriod, AssistantPeriodKind } from './assistant.types.js'

const DAY_MS = 24 * 60 * 60 * 1000
const BRASILIA_OFFSET_HOURS = 3
const YEAR = /^20\d{2}$/u

type CivilDay = {
  readonly day: number
  readonly month: number
  readonly weekday: number
  readonly year: number
}

function toCivilDay(now: Date): CivilDay {
  const shifted = new Date(now.getTime() - BRASILIA_OFFSET_HOURS * 60 * 60 * 1000)
  return {
    day: shifted.getUTCDate(),
    month: shifted.getUTCMonth() + 1,
    weekday: shifted.getUTCDay(),
    year: shifted.getUTCFullYear(),
  }
}

/** Meia-noite de Brasília daquele dia civil; `Date.UTC` normaliza dia 0 e mês 13. */
function midnight(params: {
  readonly day: number
  readonly month: number
  readonly year: number
}): Date {
  return new Date(Date.UTC(params.year, params.month - 1, params.day, BRASILIA_OFFSET_HOURS))
}

function period(kind: AssistantPeriodKind, from: Date, until: Date): AssistantPeriod {
  return { from, kind, until }
}

function monthPeriod(params: {
  readonly month: number
  readonly tokens: readonly string[]
  readonly today: CivilDay
  readonly at: number
}): AssistantPeriod {
  const said = params.tokens.slice(params.at + 1, params.at + 3).find((token) => YEAR.test(token))
  // Mês sem ano é o último que já começou: em dezembro, "março" é março deste ano; em fevereiro, "março" é o do ano passado.
  const year =
    said !== undefined
      ? Number(said)
      : params.month > params.today.month
        ? params.today.year - 1
        : params.today.year
  return period(
    'month',
    midnight({ day: 1, month: params.month, year }),
    midnight({ day: 1, month: params.month + 1, year }),
  )
}

/** O período citado (nome de mês primeiro; depois o primeiro citado), ou `null` (o respondedor usa o padrão do portal, 30 dias). */
export function resolveAssistantPeriod(params: {
  readonly now: Date
  readonly tokens: readonly string[]
}): AssistantPeriod | null {
  const today = toCivilDay(params.now)
  // Nome de mês vence "mês": "resumo do mês de novembro" é novembro, não o mês corrente.
  const monthAt = params.tokens.findIndex((token) => ASSISTANT_MONTHS[token] !== undefined)
  const month = ASSISTANT_MONTHS[params.tokens[monthAt] ?? '']
  if (month !== undefined) return monthPeriod({ at: monthAt, month, today, tokens: params.tokens })
  const start = midnight(today)
  for (const [at, token] of params.tokens.entries()) {
    if (token === 'hoje') return period('today', start, new Date(start.getTime() + DAY_MS))
    if (token === 'ontem') return period('yesterday', new Date(start.getTime() - DAY_MS), start)
    if (token === 'semana') {
      // Semana de segunda a domingo.
      const monday = new Date(start.getTime() - ((today.weekday + 6) % 7) * DAY_MS)
      if (params.tokens[at + 1] === 'passada') {
        return period('last_week', new Date(monday.getTime() - 7 * DAY_MS), monday)
      }
      return period('this_week', monday, new Date(monday.getTime() + 7 * DAY_MS))
    }
    if (token === 'mespassado') {
      return period(
        'last_month',
        midnight({ ...today, day: 1, month: today.month - 1 }),
        midnight({ ...today, day: 1 }),
      )
    }
    if (token === 'mes') {
      return period(
        'this_month',
        midnight({ ...today, day: 1 }),
        midnight({ ...today, day: 1, month: today.month + 1 }),
      )
    }
  }
  return null
}
