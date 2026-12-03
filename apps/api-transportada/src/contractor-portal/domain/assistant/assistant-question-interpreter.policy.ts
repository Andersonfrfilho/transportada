/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1 (ADR-0118): a porta de entrada do motor. Texto → normalização → entidades → intent. Puro: mesma
 * entrada, mesma saída; sem rede, sem banco, sem relógio (o `now` vem de fora).
 */
import {
  collectAssistantConcepts,
  normalizeAssistantText,
} from './assistant-text-normalizer.policy.js'
import { extractAssistantEntities } from './assistant-entity-extractor.policy.js'
import { collectMeaningfulConcepts, resolveAssistantIntent } from './assistant-intent.policy.js'
import { buildAssistantQuestionSignature } from './assistant-question-signature.policy.js'
import type {
  AssistantInterpretation,
  InterpretAssistantQuestionParams,
} from './assistant.types.js'

export function interpretAssistantQuestion(
  params: InterpretAssistantQuestionParams,
): AssistantInterpretation {
  const normalized = normalizeAssistantText(params.text)
  const base = {
    normalizedText: normalized.text,
    signature: buildAssistantQuestionSignature(normalized.tokens),
    tokens: normalized.tokens,
  }
  if (normalized.tokens.length === 0)
    return { ...base, hint: null, outcome: 'unanswered', reason: 'empty' }

  const entities = extractAssistantEntities({
    normalized,
    now: params.now,
    scopeCities: params.scopeCities,
  })
  const meaningfulConcepts = collectMeaningfulConcepts({
    conceptsOf: (token) => collectAssistantConcepts([token]),
    tokens: normalized.tokens,
  })
  return { ...base, ...resolveAssistantIntent({ entities, meaningfulConcepts }) }
}
