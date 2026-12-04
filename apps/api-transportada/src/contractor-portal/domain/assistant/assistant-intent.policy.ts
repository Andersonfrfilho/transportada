/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1 (ADR-0118 §1, A2): a tabela declarativa de intents. A **ordem da tabela é a prioridade**: as regras
 * que usam a nota vêm primeiro (número/chave vence, A2), e entre elas a mais específica ("canhoto da nota") antes da
 * geral ("nota"). Depois, a ordem da spec.
 */
import {
  ASSISTANT_STOPWORDS,
  type AssistantConcept,
  type AssistantIntent,
} from './assistant.constant.js'
import type {
  AssistantEntities,
  AssistantQuery,
  AssistantUnansweredReason,
} from './assistant.types.js'

type AssistantEntityNeed = 'city' | 'note' | 'today' | null

export type AssistantIntentRule = {
  readonly intent: AssistantIntent
  /** Cada grupo precisa de ao menos um conceito presente; `[]` não exige palavra. */
  readonly requires: readonly (readonly AssistantConcept[])[]
  /** O dado sem o qual a regra não responde (A4: intent reconhecido sem o dado mínimo vai para a fila). */
  readonly needs: AssistantEntityNeed
  /** Conceitos que, sem o dado exigido, indicam que a pergunta era desta regra (motivo da fila). */
  readonly signals?: readonly AssistantConcept[]
  /** A pergunta não pode ter palavra fora destes conceitos (e das vazias): "oi" é ajuda, "oi, e o boleto?" não. */
  readonly only?: readonly AssistantConcept[]
  /** Conceitos que descartam a regra: "o que chegou hoje" (passado) não é "o que chega hoje". */
  readonly forbids?: readonly AssistantConcept[]
}

export const ASSISTANT_INTENT_RULES: readonly AssistantIntentRule[] = [
  { intent: 'note_proof', needs: 'note', requires: [['proof']] },
  { intent: 'open_occurrences', needs: 'note', requires: [['occurrence']] },
  { intent: 'note_status', needs: 'note', requires: [], signals: ['note', 'status'] },
  { intent: 'late', needs: null, requires: [['late']] },
  {
    forbids: ['delivered'],
    intent: 'in_transit_today',
    needs: 'today',
    requires: [['arrive', 'delivery', 'forecast', 'transit']],
  },
  {
    forbids: ['delivered'],
    intent: 'city_forecast',
    needs: 'city',
    requires: [['arrive', 'forecast', 'transit']],
  },
  { intent: 'open_occurrences', needs: null, requires: [['occurrence']] },
  { intent: 'period_summary', needs: null, requires: [['summary']] },
  { intent: 'returns', needs: null, requires: [['returns']] },
  { intent: 'city_delivery_time', needs: 'city', requires: [['duration']] },
  { intent: 'help', needs: null, only: ['greeting', 'help'], requires: [['greeting', 'help']] },
]

function hasConcepts(rule: AssistantIntentRule, concepts: ReadonlySet<AssistantConcept>): boolean {
  return rule.requires.every((group) => group.some((concept) => concepts.has(concept)))
}

type RuleOutcome =
  | { readonly kind: 'match'; readonly query: AssistantQuery }
  | { readonly kind: 'miss' }
  | { readonly kind: 'short'; readonly reason: AssistantUnansweredReason }

/** `null` só se a regra e o dado exigido divergirem (a guarda `missingEntity` já barrou antes). */
function buildQuery(intent: AssistantIntent, entities: AssistantEntities): AssistantQuery | null {
  const { cities, note, period } = entities
  const city = cities.length === 1 ? (cities[0] ?? null) : null
  switch (intent) {
    case 'city_delivery_time':
      return city === null ? null : { city, intent, period }
    case 'city_forecast':
      return city === null ? null : { city, intent }
    case 'help':
      return { intent }
    case 'in_transit_today':
      return period === null ? null : { city, intent, period }
    case 'late':
      return { city, intent }
    case 'note_proof':
    case 'note_status':
      return note === null ? null : { intent, note }
    case 'open_occurrences':
      return { intent, note, period }
    case 'period_summary':
    case 'returns':
      return { intent, period }
  }
}

/** O dado exigido falta? `null` quando está tudo lá. "Hoje" faltando não é motivo de fila: a regra só não é esta. */
function missingEntity(
  need: AssistantEntityNeed,
  entities: AssistantEntities,
): AssistantUnansweredReason | 'skip' | null {
  if (need === 'note') return entities.note === null ? 'missing_note' : null
  if (need === 'city') {
    if (entities.cities.length === 1) return null
    return entities.cities.length > 1 ? 'ambiguous_city' : 'missing_city'
  }
  if (need === 'today') return entities.period?.kind === 'today' ? null : 'skip'
  return null
}

function isOnly(
  allowed: readonly AssistantConcept[],
  meaningful: ReadonlySet<AssistantConcept> | null,
): boolean {
  if (meaningful === null) return false
  return [...meaningful].every((concept) => allowed.includes(concept))
}

function evaluateRule(params: {
  readonly entities: AssistantEntities
  readonly meaningfulConcepts: ReadonlySet<AssistantConcept> | null
  readonly rule: AssistantIntentRule
}): RuleOutcome {
  const { entities, rule } = params
  const signalled = rule.signals?.some((concept) => entities.concepts.has(concept)) ?? false
  if (rule.requires.length === 0 && !signalled && entities.note === null) return { kind: 'miss' }
  if (!hasConcepts(rule, entities.concepts)) return { kind: 'miss' }
  if (rule.forbids?.some((concept) => entities.concepts.has(concept)) === true)
    return { kind: 'miss' }
  if (rule.only !== undefined && !isOnly(rule.only, params.meaningfulConcepts))
    return { kind: 'miss' }
  const missing = missingEntity(rule.needs, entities)
  if (missing === 'skip') return { kind: 'miss' }
  if (missing !== null) return { kind: 'short', reason: missing }
  const query = buildQuery(rule.intent, entities)
  return query === null ? { kind: 'miss' } : { kind: 'match', query }
}

export type ResolveAssistantIntentResult =
  | { readonly outcome: 'answer'; readonly query: AssistantQuery }
  | {
      readonly hint: AssistantIntent | null
      readonly outcome: 'unanswered'
      readonly reason: AssistantUnansweredReason
    }

/**
 * Conceitos de **todas** as palavras com conteúdo, ou `null` se alguma palavra não é de vocabulário nem vazia nem
 * número. Serve à regra `only`: "oi" sozinho é ajuda, "oi, quero o boleto" vai para a fila.
 */
export function collectMeaningfulConcepts(params: {
  readonly conceptsOf: (token: string) => ReadonlySet<AssistantConcept>
  readonly tokens: readonly string[]
}): ReadonlySet<AssistantConcept> | null {
  const all = new Set<AssistantConcept>()
  for (const token of params.tokens) {
    if (ASSISTANT_STOPWORDS.has(token) || /^\d+$/u.test(token)) continue
    const concepts = params.conceptsOf(token)
    if (concepts.size === 0) return null
    for (const concept of concepts) all.add(concept)
  }
  return all
}

/** A primeira regra da tabela que responde; sem nenhuma, o primeiro "quase" dá o motivo da fila. */
export function resolveAssistantIntent(params: {
  readonly entities: AssistantEntities
  readonly meaningfulConcepts: ReadonlySet<AssistantConcept> | null
}): ResolveAssistantIntentResult {
  // Antes de qualquer regra: resposta errada com confiança é pior que a fila (A4).
  if (params.entities.concepts.has('blocker')) {
    return { hint: null, outcome: 'unanswered', reason: 'blocked_topic' }
  }
  if (params.entities.unsupportedPeriod) {
    return { hint: null, outcome: 'unanswered', reason: 'unsupported_period' }
  }
  let firstShort: {
    readonly hint: AssistantIntent
    readonly reason: AssistantUnansweredReason
  } | null = null
  for (const rule of ASSISTANT_INTENT_RULES) {
    const outcome = evaluateRule({ ...params, rule })
    if (outcome.kind === 'match') return { outcome: 'answer', query: outcome.query }
    if (outcome.kind === 'short' && firstShort === null) {
      firstShort = { hint: rule.intent, reason: outcome.reason }
    }
  }
  if (firstShort !== null) return { ...firstShort, outcome: 'unanswered' }
  return { hint: null, outcome: 'unanswered', reason: 'no_intent' }
}
