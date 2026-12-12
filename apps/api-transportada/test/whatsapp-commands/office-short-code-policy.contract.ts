/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.5 (D4): o código curto da prévia do grupo do escritório. Alfabeto sem `I L O 0 1`, gerador injetável
 * (produção usa `crypto.getRandomValues`) e normalização do que o escritório digita no celular.
 */
import { describe, expect, test } from 'bun:test'

import {
  OFFICE_SHORT_CODE_ALPHABET,
  OFFICE_SHORT_CODE_LENGTH,
} from '../../src/whatsapp-commands/domain/office-command.constant.js'
import {
  generateOfficeShortCode,
  normalizeOfficeShortCode,
} from '../../src/whatsapp-commands/domain/office-short-code.policy.js'

/** Gerador determinístico: devolve os bytes da fila, na ordem, e repete o último quando acabam. */
function fixedRandom(bytes: readonly number[]): (size: number) => Uint8Array {
  let cursor = 0
  return (size) => {
    const out = new Uint8Array(size)
    for (let index = 0; index < size; index += 1) {
      out[index] = bytes[Math.min(cursor, bytes.length - 1)] ?? 0
      cursor += 1
    }
    return out
  }
}

describe('generateOfficeShortCode', () => {
  test('o alfabeto não tem I, L, O, 0 nem 1', () => {
    expect(OFFICE_SHORT_CODE_ALPHABET).toHaveLength(31)
    for (const forbidden of ['I', 'L', 'O', '0', '1']) {
      expect(OFFICE_SHORT_CODE_ALPHABET.includes(forbidden)).toBe(false)
    }
  })

  test('com o gerador injetado o resultado é determinístico: byte N vira a letra N do alfabeto', () => {
    expect(generateOfficeShortCode(fixedRandom([0, 1, 2, 30]))).toBe('ABC9')
    expect(generateOfficeShortCode(fixedRandom([0, 1, 2, 30]))).toBe('ABC9')
  })

  test('byte acima do múltiplo de 31 é descartado (sem viés de módulo)', () => {
    // 248 = 8 * 31: 248..255 não entram; o próximo byte aceito é o que vale.
    const code = generateOfficeShortCode(fixedRandom([255, 248, 0, 255, 1, 2, 3]))
    expect(code).toBe('ABCD')
  })

  test('tem 4 caracteres, todos do alfabeto, em 500 sorteios reais', () => {
    for (let index = 0; index < 500; index += 1) {
      const code = generateOfficeShortCode((size) => crypto.getRandomValues(new Uint8Array(size)))
      expect(code).toHaveLength(OFFICE_SHORT_CODE_LENGTH)
      expect([...code].every((char) => OFFICE_SHORT_CODE_ALPHABET.includes(char))).toBe(true)
    }
  })

  test('gerador que só devolve byte descartado não gira para sempre', () => {
    expect(() => generateOfficeShortCode(fixedRandom([255]))).toThrow()
  })
})

describe('normalizeOfficeShortCode', () => {
  test('maiúscula e sem espaços nas pontas', () => {
    expect(normalizeOfficeShortCode(' k7m2 ')).toBe('K7M2')
  })

  test('recusa tamanho errado, caractere fora do alfabeto e vazio', () => {
    expect(normalizeOfficeShortCode('K7M')).toBeUndefined()
    expect(normalizeOfficeShortCode('K7M2X')).toBeUndefined()
    expect(normalizeOfficeShortCode('K7M0')).toBeUndefined()
    expect(normalizeOfficeShortCode('K7MI')).toBeUndefined()
    expect(normalizeOfficeShortCode('K7-2')).toBeUndefined()
    expect(normalizeOfficeShortCode('')).toBeUndefined()
  })
})
