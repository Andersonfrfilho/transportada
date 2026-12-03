/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1: as interfaces que a T4.2 (respondedores), a T4.3 (fila e rotas) e a T4.6 (telas) herdam. O motor
 * (`domain/assistant/`) decide **o que** responder; estas portas decidem **com que dados**, sempre sobre o
 * `ContractorScope` da conta.
 */
import type { CompanyContext } from '../../../identity/domain/tenant-context.js'
import type {
  AssistantIntent,
  AssistantSuggestionId,
} from '../../domain/assistant/assistant.constant.js'
import type {
  AssistantCity,
  AssistantQuery,
  AssistantUnansweredReason,
} from '../../domain/assistant/assistant.types.js'
import type { ContractorScope } from '../../domain/contractor-scope.policy.js'
import type { ContractorDeliveryStage } from '../../domain/contractor-whatsapp-query.policy.js'

/**
 * Os cartões (A3). Nota sempre pela chave de acesso, nunca id interno (ADR-0050 §4). A T4.2 acrescenta aqui as
 * variantes dos demais intents (lista, contagem por tipo, resumo, tempo por cidade); o portal valida por `type`.
 */
export type ContractorAssistantCard =
  | {
      readonly accessKey: string
      readonly action: 'open-delivery'
      readonly deliveredAt: string | null
      readonly estimatedArrivalAt: string | null
      readonly number: string
      readonly series: string
      readonly stage: ContractorDeliveryStage
      readonly type: 'delivery'
    }
  /** Nota que não existe **e** nota de outro contratante: a mesma resposta, sem oráculo de existência. */
  | { readonly type: 'note_not_found' }

export type ContractorAssistantAnswer = {
  readonly cards: readonly ContractorAssistantCard[]
  readonly intent: AssistantIntent
  readonly suggestions: readonly AssistantSuggestionId[]
}

type ContractorAssistantScopeParams = {
  readonly context: CompanyContext
  /** Só de `repository.resolveScope({ context })`. Nunca montado a partir do texto ou da requisição. */
  readonly scope: ContractorScope
}

/** T4.2 implementa: um respondedor por intent, cada um chamando a consulta existente com este recorte. */
export type ContractorAssistantResponderPort = {
  readonly answer: (
    params: ContractorAssistantScopeParams & { readonly now: Date; readonly query: AssistantQuery },
  ) => Promise<ContractorAssistantAnswer>
}

/** T4.3 implementa: as cidades dos destinatários do recorte, com cache de 5 min por usuário. */
export type ContractorAssistantCityPort = {
  readonly listScopeCities: (
    params: ContractorAssistantScopeParams,
  ) => Promise<readonly AssistantCity[]>
}

/**
 * O que a T4.3 grava em `contractor_assistant_questions` quando não há resposta (A4). Conteúdo do cliente: nunca
 * em log, Sentry, métrica nem payload de fila (A8). O log leva só `reason` e `hint`.
 */
export type ContractorAssistantQuestionDraft = {
  readonly hint: AssistantIntent | null
  readonly normalizedText: string
  readonly reason: AssistantUnansweredReason
  readonly signature: string
  readonly tokens: readonly string[]
}

export type ContractorAssistantResult =
  | { readonly answer: ContractorAssistantAnswer; readonly outcome: 'answered' }
  | {
      readonly draft: ContractorAssistantQuestionDraft
      readonly outcome: 'unanswered'
      readonly suggestions: readonly AssistantSuggestionId[]
    }

export type AskContractorAssistant = (
  input: ContractorAssistantScopeParams & { readonly text: string },
) => Promise<ContractorAssistantResult>
