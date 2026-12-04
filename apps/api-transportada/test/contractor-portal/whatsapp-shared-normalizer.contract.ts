/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.7: o bot do WhatsApp e o assistente do portal dividem a mesma base de normalização, e o resultado do bot
 * é o de antes (minúsculas, sem acento, espaços simples, pontuação preservada).
 */
import { describe, expect, test } from 'bun:test'

import { foldAssistantText } from '../../src/contractor-portal/domain/assistant/assistant-text-normalizer.policy.js'
import { normalizeContractorWhatsAppText } from '../../src/contractor-portal/domain/contractor-whatsapp-query.policy.js'

describe('normalizador comum do bot e do assistente (spec 354 T4.7)', () => {
  test.each([
    ['Cadê a NF-e nº 48213?', 'cade a nf-e nº 48213?'],
    ['  AJUDA \n  ', 'ajuda'],
    ['Previsão   da 48213/1', 'previsao da 48213/1'],
    ['', ''],
  ])('%j vira %j nos dois', (input, expected) => {
    expect(normalizeContractorWhatsAppText(input)).toBe(expected)
    expect(foldAssistantText(input)).toBe(expected)
  })
})
