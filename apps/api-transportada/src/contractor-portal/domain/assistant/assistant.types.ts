/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1: os tipos do motor do assistente. Repare no que **não** está aqui: nenhum `companyId`, `contractorId`,
 * documento ou recorte. O motor só lê texto; quem diz de quem são as notas é `ContractorScope`, passado à parte pelo
 * caso de uso (ADR-0050 §2).
 */
import type { AssistantConcept, AssistantIntent } from './assistant.constant.js'
import type { NormalizedAssistantText } from './assistant-text-normalizer.policy.js'

export type AssistantNoteReference =
  | { readonly accessKey: string; readonly kind: 'access_key' }
  | { readonly kind: 'number'; readonly number: string; readonly series: null | string }

export type AssistantPeriodKind =
  | 'last_month'
  | 'last_week'
  | 'month'
  | 'this_month'
  | 'this_week'
  | 'today'
  | 'yesterday'

/** `from` inclusivo, `until` exclusivo, em dias civis de Brasília. */
export type AssistantPeriod = {
  readonly from: Date
  readonly kind: AssistantPeriodKind
  readonly until: Date
}

/** Cidade como o recorte a conhece (nome e UF do cadastro do destinatário). */
export type AssistantCity = {
  readonly name: string
  readonly state: string
  /** `normalizeAssistantText(name).tokens` já calculado pela porta (cache); sem ele, o extrator calcula. */
  readonly tokens?: readonly string[]
}

export type AssistantEntities = {
  readonly cities: readonly AssistantCity[]
  readonly concepts: ReadonlySet<AssistantConcept>
  readonly note: AssistantNoteReference | null
  readonly period: AssistantPeriod | null
  /** Período citado que o motor não sabe montar ("últimos 3 meses", "amanhã"). */
  readonly unsupportedPeriod: boolean
}

export type ExtractAssistantEntitiesParams = {
  readonly normalized: NormalizedAssistantText
  readonly now: Date
  /** As cidades dos destinatários do recorte (T4.3 lê do banco, com cache de 5 min por usuário). */
  readonly scopeCities: readonly AssistantCity[]
}

/** O que responder: um intent e só os parâmetros dele. Nenhum campo de recorte, de propósito. */
export type AssistantQuery =
  | {
      readonly intent: 'city_delivery_time'
      readonly city: AssistantCity
      readonly period: AssistantPeriod | null
    }
  | { readonly intent: 'city_forecast'; readonly city: AssistantCity }
  | { readonly intent: 'help' }
  | {
      readonly intent: 'in_transit_today'
      readonly city: AssistantCity | null
      readonly period: AssistantPeriod
    }
  | { readonly intent: 'late'; readonly city: AssistantCity | null }
  | { readonly intent: 'note_proof'; readonly note: AssistantNoteReference }
  | { readonly intent: 'note_status'; readonly note: AssistantNoteReference }
  | {
      readonly intent: 'open_occurrences'
      readonly note: AssistantNoteReference | null
      readonly period: AssistantPeriod | null
    }
  | { readonly intent: 'period_summary'; readonly period: AssistantPeriod | null }
  | { readonly intent: 'returns'; readonly period: AssistantPeriod | null }

/**
 * Por que ficou sem resposta (A4). `no_intent`: nenhuma regra casou. `missing_note`/`missing_city`: o intent foi
 * reconhecido mas falta o dado mínimo ("previsão" sem cidade). `ambiguous_city`: mais de uma cidade do recorte citada.
 * `blocked_topic`: assunto fora do motor (boleto, XML, cancelamento). `unsupported_period`: período que não sabe montar.
 */
export type AssistantUnansweredReason =
  | 'ambiguous_city'
  | 'blocked_topic'
  | 'empty'
  | 'missing_city'
  | 'missing_note'
  | 'no_intent'
  | 'unsupported_period'

type AssistantInterpretationBase = {
  /** Texto normalizado: chave da deduplicação de 24 h (A4). Conteúdo do cliente — nunca em log. */
  readonly normalizedText: string
  /** Assinatura de agrupamento da fila (A4). Conteúdo do cliente — nunca em log. */
  readonly signature: string
  readonly tokens: readonly string[]
}

export type AssistantInterpretation = AssistantInterpretationBase &
  (
    | { readonly outcome: 'answer'; readonly query: AssistantQuery }
    | {
        /** O intent que quase casou (para a fila e para métrica); `null` em `no_intent`/`empty`. */
        readonly hint: AssistantIntent | null
        readonly outcome: 'unanswered'
        readonly reason: AssistantUnansweredReason
      }
  )

export type InterpretAssistantQuestionParams = {
  readonly now: Date
  readonly scopeCities: readonly AssistantCity[]
  readonly text: string
}
