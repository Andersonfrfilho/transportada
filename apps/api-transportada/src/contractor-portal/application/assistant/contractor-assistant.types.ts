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
  AssistantNoteReference,
  AssistantQuery,
  AssistantUnansweredReason,
} from '../../domain/assistant/assistant.types.js'
import type { ContractorDeliveryPeriod } from '../../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../../domain/contractor-scope.policy.js'
import type { ContractorDeliveryStage } from '../../domain/contractor-whatsapp-query.policy.js'
import type {
  ContractorOccurrenceListItem,
  ContractorOccurrenceTypeCount,
} from '../../infrastructure/contractor-occurrence.query.js'
import type {
  ContractorBreakdownList,
  ContractorDeliveryHoursRow,
  ContractorReturnReasonRow,
} from '../contractor-delivery-breakdown.types.js'
import type { ContractorProofRecord } from '../contractor-delivery-proof.types.js'
import type {
  ContractorDelivery,
  ContractorDeliverySummaryCounts,
  ContractorDeliveryTimes,
} from '../contractor-portal.types.js'

/** A nota como o cartão a mostra: chave de acesso (ação `open-delivery`), número e série. Nunca id interno. */
type ContractorAssistantNoteCard = {
  readonly accessKey: string
  readonly action: 'open-delivery'
  readonly number: string
  readonly series: string
}

/** `from` inclusivo, `until` exclusivo, em ISO: o portal escreve "este mês", "últimos 30 dias". */
type ContractorAssistantCardPeriod = { readonly from: string; readonly until: string }

/**
 * Os cartões (A3). Nota sempre pela chave de acesso, nunca id interno (ADR-0050 §4); valor sempre texto decimal. As
 * frases moram no `assistant.locale.json` do portal: aqui só dados, e o portal valida por `type`.
 */
export type ContractorAssistantCard =
  | (ContractorAssistantNoteCard & {
      readonly deliveredAt: string | null
      readonly estimatedArrivalAt: string | null
      readonly stage: ContractorDeliveryStage
      readonly type: 'delivery'
    })
  /** Nota que não existe **e** nota de outro contratante: a mesma resposta, sem oráculo de existência. */
  | { readonly type: 'note_not_found' }
  /** A lista passou do teto: "ver todas" abre a lista do portal com este filtro. */
  | {
      readonly search: string | null
      readonly status: 'late' | 'transit'
      readonly type: 'see_all'
    }
  | (ContractorAssistantNoteCard & {
      readonly hasThumbnail: boolean
      readonly proofs: number
      readonly type: 'note_proofs'
    })
  | (ContractorAssistantNoteCard & {
      readonly occurrences: readonly {
        readonly decided: boolean
        readonly openedAt: string
        readonly typeName: string
      }[]
      readonly type: 'note_occurrences'
    })
  | {
      readonly byType: readonly ContractorOccurrenceTypeCount[]
      readonly open: number
      readonly period: ContractorAssistantCardPeriod
      readonly type: 'open_occurrences'
    }
  | (ContractorDeliverySummaryCounts & {
      readonly onTime: number
      readonly period: ContractorAssistantCardPeriod
      readonly type: 'period_summary'
      readonly value: ContractorDeliveryTimes['value']
      readonly withEstimate: number
    })
  | {
      readonly period: ContractorAssistantCardPeriod
      readonly reasons: readonly { readonly count: number; readonly reason: string | null }[]
      readonly returned: number
      readonly type: 'returns'
    }
  | {
      readonly city: string
      readonly delivered: number
      readonly issuedToDeliveredHours: number | null
      readonly loadedToDeliveredHours: number | null
      readonly period: ContractorAssistantCardPeriod
      readonly state: string
      readonly type: 'city_delivery_time'
    }

export type ContractorAssistantAnswer = {
  readonly cards: readonly ContractorAssistantCard[]
  readonly intent: AssistantIntent
  readonly suggestions: readonly AssistantSuggestionId[]
}

export type ContractorAssistantScopeParams = {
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

/**
 * As cidades dos destinatários do recorte, com cache de 5 min por usuário **e** recorte, já normalizadas (`tokens`):
 * com milhares de cidades, normalizar a cada pergunta custaria dezenas de ms de CPU.
 */
export type ContractorAssistantCityPort = {
  readonly listScopeCities: (
    params: ContractorAssistantScopeParams,
  ) => Promise<readonly AssistantCity[]>
}

/**
 * T4.2: o que os respondedores leem, sempre com o recorte inteiro. Cada método é uma consulta que o portal já usa
 * (lista, resumo, relatório, ocorrências, comprovantes) mais a busca por número; nenhum aceita documento.
 */
export type ContractorAssistantDataPort = {
  /** Recorte inteiro (sem teto de 100), até `ASSISTANT_NOTE_MATCH_LIMIT`, emissão mais recente primeiro. */
  readonly findDeliveriesByNumber: (
    params: ContractorAssistantScopeParams & { readonly note: AssistantNoteReference },
  ) => Promise<readonly ContractorDelivery[]>
  readonly listDeliveries: (
    params: ContractorAssistantScopeParams & {
      readonly city: AssistantCity | null
      readonly estimatedArrival: ContractorDeliveryPeriod | null
      readonly limit: number
      readonly now: Date
      readonly status: 'late' | 'transit'
    },
  ) => Promise<{ readonly deliveries: readonly ContractorDelivery[]; readonly hasMore: boolean }>
  /** `documentIds` só da busca por número (já recortada). */
  readonly listNoteOccurrences: (
    params: ContractorAssistantScopeParams & { readonly documentIds: readonly string[] },
  ) => Promise<readonly ContractorOccurrenceListItem[]>
  /** `documentIds` só da busca por número (já recortada); canhoto recusado não sai. */
  readonly listNoteProofs: (params: {
    readonly context: CompanyContext
    readonly documentIds: readonly string[]
  }) => Promise<readonly ContractorProofRecord[]>
  readonly summarizeCityDeliveryTime: (
    params: ContractorAssistantScopeParams & {
      readonly city: AssistantCity
      readonly period: ContractorDeliveryPeriod
    },
  ) => Promise<ContractorDeliveryHoursRow | null>
  readonly summarizeOpenOccurrences: (
    params: ContractorAssistantScopeParams & { readonly period: ContractorDeliveryPeriod },
  ) => Promise<{
    readonly byType: readonly ContractorOccurrenceTypeCount[]
    readonly open: number
  }>
  readonly summarizePeriod: (
    params: ContractorAssistantScopeParams & {
      readonly now: Date
      readonly period: ContractorDeliveryPeriod
    },
  ) => Promise<ContractorDeliverySummaryCounts & { readonly times: ContractorDeliveryTimes }>
  readonly summarizeReturns: (
    params: ContractorAssistantScopeParams & { readonly period: ContractorDeliveryPeriod },
  ) => Promise<ContractorBreakdownList<ContractorReturnReasonRow>>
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
