/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.2: um respondedor por intent (A2), cada um sobre uma consulta que o portal já usa e sempre com o recorte
 * que o caso de uso resolveu. Sem período na pergunta, vale o padrão do portal (os últimos 30 dias).
 */
import {
  ASSISTANT_LIST_LIMIT,
  ASSISTANT_SUGGESTION_IDS,
  type AssistantIntent,
} from '../../domain/assistant/assistant.constant.js'
import type { AssistantPeriod, AssistantQuery } from '../../domain/assistant/assistant.types.js'
import {
  resolveContractorDeliveryPeriod,
  type ContractorDeliveryPeriod,
} from '../../domain/contractor-delivery-period.policy.js'
import {
  answerNoteOccurrences,
  answerNoteProof,
  answerNoteStatus,
  toDeliveryCard,
} from './contractor-assistant-note-answers.service.js'
import type {
  ContractorAssistantCard,
  ContractorAssistantDataPort,
  ContractorAssistantResponderPort,
  ContractorAssistantScopeParams,
} from './contractor-assistant.types.js'

type AnswerParams = ContractorAssistantScopeParams & {
  readonly data: ContractorAssistantDataPort
  readonly now: Date
}

type Cards = Promise<readonly ContractorAssistantCard[]>

function toPeriod(period: AssistantPeriod | null, now: Date): ContractorDeliveryPeriod {
  if (period !== null) return { from: period.from, until: period.until }
  const fallback = resolveContractorDeliveryPeriod({}, now)
  if (fallback === null) throw new Error('the default contractor period is always valid')
  return fallback
}

function toCardPeriod(period: ContractorDeliveryPeriod) {
  return { from: period.from.toISOString(), until: period.until.toISOString() }
}

async function answerList(
  params: AnswerParams & {
    readonly city: { readonly name: string; readonly state: string } | null
    readonly estimatedArrival: ContractorDeliveryPeriod | null
    readonly status: 'late' | 'transit'
  },
): Cards {
  const { context, data, now, scope, city, estimatedArrival, status } = params
  const page = await data.listDeliveries({
    city,
    context,
    estimatedArrival,
    limit: ASSISTANT_LIST_LIMIT,
    now,
    scope,
    status,
  })
  const cards = page.deliveries.map(toDeliveryCard)
  if (!page.hasMore) return cards
  return [...cards, { search: city?.name ?? null, status, type: 'see_all' }]
}

async function answerOpenOccurrences(
  params: AnswerParams & { readonly period: AssistantPeriod | null },
): Cards {
  const period = toPeriod(params.period, params.now)
  const { byType, open } = await params.data.summarizeOpenOccurrences({
    context: params.context,
    period,
    scope: params.scope,
  })
  return [{ byType, open, period: toCardPeriod(period), type: 'open_occurrences' }]
}

async function answerPeriodSummary(
  params: AnswerParams & { readonly period: AssistantPeriod | null },
): Cards {
  const period = toPeriod(params.period, params.now)
  const { times, ...counts } = await params.data.summarizePeriod({
    context: params.context,
    now: params.now,
    period,
    scope: params.scope,
  })
  return [
    {
      ...counts,
      onTime: times.onTime,
      period: toCardPeriod(period),
      type: 'period_summary',
      value: times.value,
      withEstimate: times.withEstimate,
    },
  ]
}

/** O total de devolvidas soma o "Outros"; os motivos são só as linhas, já agrupadas por acento e caixa. */
async function answerReturns(
  params: AnswerParams & { readonly period: AssistantPeriod | null },
): Cards {
  const period = toPeriod(params.period, params.now)
  const { others, rows } = await params.data.summarizeReturns({
    context: params.context,
    period,
    scope: params.scope,
  })
  const returned = rows.reduce((sum, row) => sum + row.count, others?.count ?? 0)
  const reasons = rows.map((row) => ({ count: row.count, reason: row.reason }))
  return [{ period: toCardPeriod(period), reasons, returned, type: 'returns' }]
}

async function answerCityDeliveryTime(
  params: AnswerParams & {
    readonly city: { readonly name: string; readonly state: string }
    readonly period: AssistantPeriod | null
  },
): Cards {
  const period = toPeriod(params.period, params.now)
  const row = await params.data.summarizeCityDeliveryTime({
    city: params.city,
    context: params.context,
    period,
    scope: params.scope,
  })
  return [
    {
      city: params.city.name,
      delivered: row?.delivered ?? 0,
      issuedToDeliveredHours: row?.issuedToDeliveredHours ?? null,
      loadedToDeliveredHours: row?.loadedToDeliveredHours ?? null,
      period: toCardPeriod(period),
      state: params.city.state,
      type: 'city_delivery_time',
    },
  ]
}

function answerQuery(params: AnswerParams, query: AssistantQuery): Cards {
  switch (query.intent) {
    case 'note_status':
      return answerNoteStatus({ ...params, note: query.note })
    case 'note_proof':
      return answerNoteProof({ ...params, note: query.note })
    case 'open_occurrences':
      return query.note === null
        ? answerOpenOccurrences({ ...params, period: query.period })
        : answerNoteOccurrences({ ...params, note: query.note })
    case 'late':
      return answerList({ ...params, city: query.city, estimatedArrival: null, status: 'late' })
    case 'in_transit_today':
      return answerList({
        ...params,
        city: query.city,
        estimatedArrival: { from: query.period.from, until: query.period.until },
        status: 'transit',
      })
    case 'city_forecast':
      return answerList({ ...params, city: query.city, estimatedArrival: null, status: 'transit' })
    case 'period_summary':
      return answerPeriodSummary({ ...params, period: query.period })
    case 'returns':
      return answerReturns({ ...params, period: query.period })
    case 'city_delivery_time':
      return answerCityDeliveryTime({ ...params, city: query.city, period: query.period })
    case 'help':
      return Promise.resolve([])
  }
}

function suggestionsAfter(intent: AssistantIntent) {
  return ASSISTANT_SUGGESTION_IDS.filter((suggestion) => suggestion !== intent)
}

export function createContractorAssistantResponder(dependencies: {
  readonly data: ContractorAssistantDataPort
}): ContractorAssistantResponderPort {
  return {
    async answer({ context, now, query, scope }) {
      const cards = await answerQuery({ context, data: dependencies.data, now, scope }, query)
      return { cards, intent: query.intent, suggestions: suggestionsAfter(query.intent) }
    },
  }
}
