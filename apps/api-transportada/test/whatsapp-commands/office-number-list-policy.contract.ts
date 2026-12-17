/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.2 (D4): a lista de números que o escritório digita no grupo — números, faixas e separadores — vira uma
 * lista de `nNF` sem duplicata, ou um erro que o bot mostra. Policy pura: nada de rede nem banco.
 */
import { describe, expect, test } from 'bun:test'

import { OFFICE_COMMAND_MAX_NUMBERS } from '../../src/whatsapp-commands/domain/office-command.constant.js'
import { parseOfficeNumberList } from '../../src/whatsapp-commands/domain/office-number-list.policy.js'

const ok = (numbers: number[]) => ({ numbers, ok: true as const })

describe('parseOfficeNumberList — números e separadores', () => {
  test('um número', () => {
    expect(parseOfficeNumberList('1601')).toEqual(ok([1601]))
  })

  test.each([
    ['vírgula', '1601,1602,1603'],
    ['vírgula com espaço', '1601, 1602, 1603'],
    ['espaço', '1601 1602 1603'],
    ['quebra de linha', '1601\n1602\r\n1603'],
    ['ponto e vírgula', '1601;1602;1603'],
    ['mistura', ' 1601 ,\n1602 ; 1603  '],
  ])('separador: %s', (_name, text) => {
    expect(parseOfficeNumberList(text)).toEqual(ok([1601, 1602, 1603]))
  })

  test('duplicatas saem preservando a ordem da primeira aparição', () => {
    expect(parseOfficeNumberList('1603 1601 1603 1602 1601')).toEqual(ok([1603, 1601, 1602]))
  })

  test('zeros à esquerda valem o número', () => {
    expect(parseOfficeNumberList('0015 007')).toEqual(ok([15, 7]))
  })

  test('nove dígitos passam; dez ou mais, não', () => {
    expect(parseOfficeNumberList('999999999')).toEqual(ok([999_999_999]))
    expect(parseOfficeNumberList('1000000000')).toEqual({
      detail: '1000000000',
      ok: false,
      reason: 'invalid_token',
    })
    expect(parseOfficeNumberList('99999999999999999999')).toMatchObject({
      ok: false,
      reason: 'invalid_token',
    })
  })

  test('zero não é número de nota', () => {
    expect(parseOfficeNumberList('0')).toEqual({ detail: '0', ok: false, reason: 'invalid_token' })
    expect(parseOfficeNumberList('1601 000')).toEqual({
      detail: '000',
      ok: false,
      reason: 'invalid_token',
    })
  })
})

describe('parseOfficeNumberList — faixas', () => {
  test('faixa inclusiva', () => {
    expect(parseOfficeNumberList('1520-1523')).toEqual(ok([1520, 1521, 1522, 1523]))
  })

  test('faixa de um número só', () => {
    expect(parseOfficeNumberList('1520-1520')).toEqual(ok([1520]))
  })

  test('espaços em volta do hífen e travessão (en dash, em dash)', () => {
    expect(parseOfficeNumberList('1520 - 1522')).toEqual(ok([1520, 1521, 1522]))
    expect(parseOfficeNumberList('1520–1522')).toEqual(ok([1520, 1521, 1522]))
    expect(parseOfficeNumberList('1520 — 1522')).toEqual(ok([1520, 1521, 1522]))
  })

  test('faixa misturada com números, sem duplicar o que se repete', () => {
    expect(parseOfficeNumberList('1530 1528-1530, 1601')).toEqual(ok([1530, 1528, 1529, 1601]))
  })

  test('faixa invertida é erro', () => {
    expect(parseOfficeNumberList('1540-1520')).toEqual({
      detail: '1540-1520',
      ok: false,
      reason: 'inverted_range',
    })
  })

  test('faixa de exatamente 500 passa; 501 é erro e nunca é expandida', () => {
    const exact = parseOfficeNumberList('1-500')
    expect(exact).toMatchObject({ ok: true })
    expect(exact.ok && exact.numbers).toHaveLength(OFFICE_COMMAND_MAX_NUMBERS)
    expect(parseOfficeNumberList('1-501')).toEqual({
      detail: '1-501',
      ok: false,
      reason: 'range_too_large',
    })
    expect(parseOfficeNumberList('1-999999999')).toMatchObject({
      ok: false,
      reason: 'range_too_large',
    })
  })

  test('ponta da faixa inválida é token inválido', () => {
    expect(parseOfficeNumberList('0-5')).toMatchObject({ ok: false, reason: 'invalid_token' })
    expect(parseOfficeNumberList('5-1000000000')).toMatchObject({
      ok: false,
      reason: 'invalid_token',
    })
    expect(parseOfficeNumberList('10-')).toMatchObject({ ok: false, reason: 'invalid_token' })
    expect(parseOfficeNumberList('-10')).toMatchObject({ ok: false, reason: 'invalid_token' })
    expect(parseOfficeNumberList('1-2-3')).toMatchObject({ ok: false, reason: 'invalid_token' })
  })
})

describe('parseOfficeNumberList — limite e erros', () => {
  test('o teto é de 500 números distintos', () => {
    expect(OFFICE_COMMAND_MAX_NUMBERS).toBe(500)
    const first = parseOfficeNumberList('1-300 301-500')
    expect(first.ok && first.numbers).toHaveLength(500)
    expect(parseOfficeNumberList('1-300 301-501')).toEqual({ ok: false, reason: 'too_many' })
  })

  test('o teto vale depois de tirar as duplicatas', () => {
    const result = parseOfficeNumberList('1-500 1-500 250')
    expect(result.ok && result.numbers).toHaveLength(500)
  })

  test('lista vazia ou só separadores é erro', () => {
    expect(parseOfficeNumberList('')).toEqual({ ok: false, reason: 'empty' })
    expect(parseOfficeNumberList('   \n ,; ')).toEqual({ ok: false, reason: 'empty' })
  })

  test.each([
    ['letras', 'abc', 'abc'],
    ['número com letra', '15x', '15x'],
    ['decimal', '15.5', '15.5'],
    ['negativo', '-15', '-15'],
    ['injeção óbvia', '1; drop table', 'drop'],
    ['aspas', "1601 '1602'", "'1602'"],
    ['palavra no meio', '1601 emitir 1602', 'emitir'],
  ])('token inválido (%s) volta para o bot mostrar', (_name, text, detail) => {
    expect(parseOfficeNumberList(text)).toEqual({ detail, ok: false, reason: 'invalid_token' })
  })

  test('o primeiro token inválido é o devolvido, mesmo depois de números bons', () => {
    expect(parseOfficeNumberList('1601 1602 15x 1603 zz')).toEqual({
      detail: '15x',
      ok: false,
      reason: 'invalid_token',
    })
  })
})
