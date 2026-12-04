/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 A1: o portal pode perguntar por uma sugestão (`{ suggestionId }`) em vez de texto. Cada sugestão é um
 * intent sem parâmetro digitado, então não passa pelo normalizador nem vira pergunta na fila.
 */
import type { AssistantSuggestionId } from './assistant.constant.js'
import { resolveAssistantPeriod } from './assistant-period.policy.js'
import type { AssistantQuery } from './assistant.types.js'

export function buildAssistantSuggestionQuery(params: {
  readonly now: Date
  readonly suggestionId: AssistantSuggestionId
}): AssistantQuery {
  switch (params.suggestionId) {
    case 'help':
      return { intent: 'help' }
    case 'in_transit_today': {
      const period = resolveAssistantPeriod({ now: params.now, tokens: ['hoje'] })
      if (period === null) throw new Error('"hoje" always resolves to a period')
      return { city: null, intent: 'in_transit_today', period }
    }
    case 'late':
      return { city: null, intent: 'late' }
    case 'open_occurrences':
      return { intent: 'open_occurrences', note: null, period: null }
    case 'period_summary':
      return { intent: 'period_summary', period: null }
    case 'returns':
      return { intent: 'returns', period: null }
  }
}
