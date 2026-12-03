/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1 (ADR-0118 §1): normalização da pergunta. Puro e determinístico: nenhuma rede, nenhum modelo.
 */
import {
  ASSISTANT_CONCEPTS,
  ASSISTANT_PHRASES,
  ASSISTANT_QUESTION_MAX_LENGTH,
  ASSISTANT_STOPWORDS,
  ASSISTANT_TYPO_EXCLUDED,
  ASSISTANT_TYPO_MIN_LENGTH,
  type AssistantConcept,
} from './assistant.constant.js'

export type NormalizedAssistantText = {
  /** Sem acento, minúsculo, pontuação preservada: é daqui que saem número com série e chave de acesso. */
  readonly raw: string
  /** Só letras, dígitos e espaços simples, com sinônimos e abreviações já reescritos. */
  readonly text: string
  readonly tokens: readonly string[]
}

const PHRASES_LONGEST_FIRST = Object.entries(ASSISTANT_PHRASES).toSorted(
  ([left], [right]) => right.length - left.length,
)

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/gu, '')
}

/** Minúsculas, sem acento e com espaços simples: a base que o assistente do portal e o bot do WhatsApp dividem. */
export function foldAssistantText(text: string): string {
  return stripAccents(text).toLowerCase().replace(/\s+/gu, ' ').trim()
}

function rewritePhrases(text: string): string {
  let padded = ` ${text} `
  for (const [phrase, canonical] of PHRASES_LONGEST_FIRST) {
    padded = padded.replaceAll(` ${phrase} `, ` ${canonical} `)
  }
  return padded.trim()
}

/** "Cadê a NF-e nº 48213/1?" → raw "cade a nf-e  48213/1?", text "cade a nfe 48213 1". */
export function normalizeAssistantText(input: string): NormalizedAssistantText {
  const raw = stripAccents(input.slice(0, ASSISTANT_QUESTION_MAX_LENGTH))
    .toLowerCase()
    .replace(/[º°ª]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
  const spaced = raw.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const text = rewritePhrases(spaced)
  return { raw, text, tokens: text === '' ? [] : text.split(' ') }
}

/** Distância de edição com transposição (Damerau restrita), parando cedo: só interessa saber se é ≤ 1. */
export function isWithinOneEdit(left: string, right: string): boolean {
  if (left === right) return true
  if (Math.abs(left.length - right.length) > 1) return false
  let start = 0
  while (start < left.length && left[start] === right[start]) start += 1
  const restLeft = left.slice(start)
  const restRight = right.slice(start)
  if (left.length === right.length) {
    if (restLeft.slice(1) === restRight.slice(1)) return true
    return (
      restLeft[0] === restRight[1] &&
      restLeft[1] === restRight[0] &&
      restLeft.slice(2) === restRight.slice(2)
    )
  }
  return left.length > right.length
    ? restLeft.slice(1) === restRight
    : restLeft === restRight.slice(1)
}

function matchesConcept(token: string, concept: AssistantConcept): boolean {
  const { prefixes, words } = ASSISTANT_CONCEPTS[concept]
  const wordList: readonly string[] = words
  if (wordList.includes(token)) return true
  if (prefixes.some((prefix: string) => token.startsWith(prefix))) return true
  if (token.length < ASSISTANT_TYPO_MIN_LENGTH) return false
  // Bloqueio só por palavra exata: "preto" (Ribeirão Preto) a uma letra de "preco" não pode calar a pergunta.
  if (concept === 'blocker') return false
  if (ASSISTANT_TYPO_EXCLUDED.has(token) || ASSISTANT_STOPWORDS.has(token)) return false
  if (
    wordList.some(
      (word) => word.length >= ASSISTANT_TYPO_MIN_LENGTH && isWithinOneEdit(token, word),
    )
  ) {
    return true
  }
  return prefixes.some((prefix: string) => isTypoOfPrefix(token, prefix))
}

/** Prefixo só tolera erro a partir de 7 letras: "previs" errado já é "precis" (preciso), que não é previsão. */
const PREFIX_TYPO_MIN_LENGTH = 7

function isTypoOfPrefix(token: string, prefix: string): boolean {
  if (prefix.length < PREFIX_TYPO_MIN_LENGTH) return false
  return [prefix.length - 1, prefix.length, prefix.length + 1].some(
    (length) => token.length >= length && isWithinOneEdit(token.slice(0, length), prefix),
  )
}

const CONCEPT_NAMES = Object.keys(ASSISTANT_CONCEPTS) as AssistantConcept[]

/** Os conceitos de cada palavra; palavra que não é de vocabulário não acrescenta nada. */
export function collectAssistantConcepts(tokens: readonly string[]): ReadonlySet<AssistantConcept> {
  const found = new Set<AssistantConcept>()
  for (const token of tokens) {
    if (/^\d+$/u.test(token)) continue
    for (const concept of CONCEPT_NAMES) {
      if (matchesConcept(token, concept)) found.add(concept)
    }
  }
  return found
}
