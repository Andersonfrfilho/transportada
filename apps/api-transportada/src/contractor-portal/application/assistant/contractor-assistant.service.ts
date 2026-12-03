/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1: liga o motor às portas. O recorte entra por parâmetro e vai inteiro para as portas; o texto só
 * escolhe o intent e os parâmetros dele. A T4.3 envolve isto no caso de uso (guarda de recurso, limite de taxa,
 * deduplicação de 24 h e gravação do rascunho).
 */
import { ASSISTANT_SUGGESTION_IDS } from '../../domain/assistant/assistant.constant.js'
import { interpretAssistantQuestion } from '../../domain/assistant/assistant-question-interpreter.policy.js'
import type {
  AskContractorAssistant,
  ContractorAssistantCityPort,
  ContractorAssistantResponderPort,
} from './contractor-assistant.types.js'

export function createAskContractorAssistant(dependencies: {
  readonly cities: ContractorAssistantCityPort
  readonly clock?: () => Date
  readonly responder: ContractorAssistantResponderPort
}): AskContractorAssistant {
  return async ({ context, scope, text }) => {
    const now = dependencies.clock?.() ?? new Date()
    const scopeCities = await dependencies.cities.listScopeCities({ context, scope })
    const interpretation = interpretAssistantQuestion({ now, scopeCities, text })
    if (interpretation.outcome === 'answer') {
      const answer = await dependencies.responder.answer({
        context,
        now,
        query: interpretation.query,
        scope,
      })
      return { answer, outcome: 'answered' }
    }
    return {
      draft: {
        hint: interpretation.hint,
        normalizedText: interpretation.normalizedText,
        reason: interpretation.reason,
        signature: interpretation.signature,
        tokens: interpretation.tokens,
      },
      outcome: 'unanswered',
      suggestions: ASSISTANT_SUGGESTION_IDS,
    }
  }
}
