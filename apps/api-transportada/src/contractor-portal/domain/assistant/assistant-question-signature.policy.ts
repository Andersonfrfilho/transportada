/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1 (A4): a assinatura que agrupa perguntas iguais na fila do painel. Palavras sem as vazias, sem
 * repetição e em ordem; todo número vira `#`, para "cadê a nota 1234" e "cadê a nota 98" caírem no mesmo grupo.
 */
import { ASSISTANT_STOPWORDS } from './assistant.constant.js'

export const ASSISTANT_SIGNATURE_NUMBER = '#'

export function buildAssistantQuestionSignature(tokens: readonly string[]): string {
  const words = tokens
    .filter((token) => !ASSISTANT_STOPWORDS.has(token))
    .map((token) => (/\d/u.test(token) ? ASSISTANT_SIGNATURE_NUMBER : token))
  return [...new Set(words)].toSorted().join(' ')
}
