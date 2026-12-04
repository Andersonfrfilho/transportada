/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 C1/C2: a aritmética dos recortes — motivo sem acento/caixa/espaço, centavos inteiros e variação.
 */
import { describe, expect, test } from 'bun:test'

import {
  isFutureEmptyBucket,
  groupReturnReasons,
  normalizeReturnReasonKey,
  subtractDecimals,
  sumDecimals,
  toPercent,
  toVariationPercent,
} from '../../src/contractor-portal/domain/contractor-delivery-breakdown.policy.js'

describe('política dos recortes do relatório (spec 354 C1/C2)', () => {
  test('o motivo é comparado sem acento, caixa e espaço extra; vazio é sem motivo', () => {
    expect(normalizeReturnReasonKey('  Endereço   NÃO localizado ')).toBe('endereco nao localizado')
    expect(normalizeReturnReasonKey('endereco nao localizado')).toBe('endereco nao localizado')
    expect(normalizeReturnReasonKey('   ')).toBe('')
    expect(normalizeReturnReasonKey(null)).toBe('')
  })

  test('os textos equivalentes viram um grupo só, com o rótulo mais frequente', () => {
    const grouped = groupReturnReasons([
      { count: 1, reason: 'recusa', value: '10.10' },
      { count: 3, reason: 'Recusa', value: '20.20' },
      { count: 2, reason: null, value: '1.00' },
    ])

    expect(grouped).toEqual([
      { count: 4, reason: 'Recusa', value: '30.30' },
      { count: 2, reason: null, value: '1.00' },
    ])
  })

  test('dinheiro soma em centavos inteiros, sem erro de ponto flutuante', () => {
    expect(sumDecimals(['0.10', '0.20'])).toBe('0.30')
    expect(subtractDecimals('1000.00', '999.99')).toBe('0.01')
    expect(sumDecimals([])).toBe('0.00')
  })

  test('percentual e variação com uma casa e sem base devolvem null', () => {
    expect(toPercent(1, 3)).toBe(33.3)
    expect(toPercent(0, 0)).toBeNull()
    expect(toVariationPercent('1800.75', '400.00')).toBe(350.2)
    expect(toVariationPercent('50.00', '100.00')).toBe(-50)
    expect(toVariationPercent('10.00', '0.00')).toBeNull()
  })

  test('semana ou mês futuro e vazio sai da série; passado zerado e futuro com valor ficam', () => {
    const friday = new Date('2026-12-04T15:00:00.000Z')
    const zero = { previousValue: '0.00', value: '0.00' }

    expect(isFutureEmptyBucket('2026-12-07', zero, friday)).toBe(true)
    expect(isFutureEmptyBucket('2026-12-01', zero, friday)).toBe(false)
    expect(isFutureEmptyBucket('2026-12', zero, friday)).toBe(false)
    expect(isFutureEmptyBucket('2027-01', zero, friday)).toBe(true)
    expect(
      isFutureEmptyBucket('2026-12-07', { previousValue: '5.00', value: '0.00' }, friday),
    ).toBe(false)
  })
})
