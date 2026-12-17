/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.2 (D5, D6): o texto do grupo do escritório, já sem a marcação do bot, vira um comando fechado.
 * Texto livre nunca muda estado (D8 da 144): o que não é comando exato é ajuda.
 */
import { describe, expect, test } from 'bun:test'

import { OFFICE_SHORT_CODE_ALPHABET } from '../../src/whatsapp-commands/domain/office-command.constant.js'
import { parseOfficeGroupCommand } from '../../src/whatsapp-commands/domain/office-group-command.policy.js'

describe('emitir <lista> [série N] [emitente K]', () => {
  test('lista simples', () => {
    expect(parseOfficeGroupCommand('emitir 1601 1602')).toEqual({
      kind: 'emit',
      numbers: [1601, 1602],
    })
  })

  test('faixa e números juntos', () => {
    expect(parseOfficeGroupCommand('emitir 1520-1522, 1601')).toEqual({
      kind: 'emit',
      numbers: [1520, 1521, 1522, 1601],
    })
    expect(parseOfficeGroupCommand('emitir 1520 - 1522')).toEqual({
      kind: 'emit',
      numbers: [1520, 1521, 1522],
    })
    expect(parseOfficeGroupCommand('emitir 1520–1522')).toEqual({
      kind: 'emit',
      numbers: [1520, 1521, 1522],
    })
  })

  test('caixa alta e baixa, mistura incluída', () => {
    for (const text of ['EMITIR 1601', 'Emitir 1601', 'eMiTiR 1601']) {
      expect(parseOfficeGroupCommand(text)).toEqual({ kind: 'emit', numbers: [1601] })
    }
  })

  test('série, com e sem acento, em qualquer caixa', () => {
    for (const text of ['emitir 1601 série 2', 'emitir 1601 serie 2', 'EMITIR 1601 SÉRIE 2']) {
      expect(parseOfficeGroupCommand(text)).toEqual({ kind: 'emit', numbers: [1601], series: '2' })
    }
  })

  test('emitente é o índice (de 1) que o bot mostrou', () => {
    expect(parseOfficeGroupCommand('emitir 1601 emitente 2')).toEqual({
      emitterIndex: 2,
      kind: 'emit',
      numbers: [1601],
    })
    expect(parseOfficeGroupCommand('EMITIR 1601 Emitente 1')).toEqual({
      emitterIndex: 1,
      kind: 'emit',
      numbers: [1601],
    })
  })

  test('série e emitente, nas duas ordens', () => {
    const expected = {
      emitterIndex: 2,
      kind: 'emit' as const,
      numbers: [1601, 1602],
      series: '1',
    }
    expect(parseOfficeGroupCommand('emitir 1601 1602 série 1 emitente 2')).toEqual(expected)
    expect(parseOfficeGroupCommand('emitir 1601 1602 emitente 2 série 1')).toEqual(expected)
  })

  test('série com zeros à esquerda vale o número', () => {
    expect(parseOfficeGroupCommand('emitir 1601 série 001')).toMatchObject({ series: '1' })
    expect(parseOfficeGroupCommand('emitir 1601 série 0')).toMatchObject({ series: '0' })
  })

  test('quebra de linha, espaços sobrando e pontuação final', () => {
    expect(parseOfficeGroupCommand('  emitir\n1601\n1602  \n')).toEqual({
      kind: 'emit',
      numbers: [1601, 1602],
    })
    expect(parseOfficeGroupCommand('emitir   1601,   1602.')).toEqual({
      kind: 'emit',
      numbers: [1601, 1602],
    })
    expect(parseOfficeGroupCommand('emitir 1601!')).toEqual({ kind: 'emit', numbers: [1601] })
    expect(parseOfficeGroupCommand('emitir 1601 série 2.')).toEqual({
      kind: 'emit',
      numbers: [1601],
      series: '2',
    })
  })

  test('sem série nem emitente, as chaves nem existem no resultado', () => {
    const result = parseOfficeGroupCommand('emitir 1601')
    expect(Object.keys(result).toSorted()).toEqual(['kind', 'numbers'])
  })

  test('sem lista é emit_invalid empty', () => {
    expect(parseOfficeGroupCommand('emitir')).toEqual({
      kind: 'emit_invalid',
      reason: 'empty',
    })
    expect(parseOfficeGroupCommand('emitir série 1')).toEqual({
      kind: 'emit_invalid',
      reason: 'empty',
    })
  })

  test('lista inválida devolve o motivo e o token para o bot mostrar', () => {
    expect(parseOfficeGroupCommand('emitir 15x 1602')).toEqual({
      detail: '15x',
      kind: 'emit_invalid',
      reason: 'invalid_token',
    })
    expect(parseOfficeGroupCommand('emitir 1540-1520')).toEqual({
      detail: '1540-1520',
      kind: 'emit_invalid',
      reason: 'inverted_range',
    })
    expect(parseOfficeGroupCommand('emitir 1-501')).toEqual({
      detail: '1-501',
      kind: 'emit_invalid',
      reason: 'range_too_large',
    })
    expect(parseOfficeGroupCommand('emitir 1-300 301-501')).toMatchObject({
      kind: 'emit_invalid',
      reason: 'too_many',
    })
  })

  test('injeção óbvia vira token inválido, nunca comando', () => {
    expect(parseOfficeGroupCommand('emitir 1; drop table')).toEqual({
      detail: 'drop',
      kind: 'emit_invalid',
      reason: 'invalid_token',
    })
    expect(parseOfficeGroupCommand("emitir 1'; DROP TABLE cte; --")).toMatchObject({
      kind: 'emit_invalid',
      reason: 'invalid_token',
    })
  })

  test('emitir repetido no meio da lista é token inválido', () => {
    expect(parseOfficeGroupCommand('emitir 1601 emitir 1602')).toEqual({
      detail: 'emitir',
      kind: 'emit_invalid',
      reason: 'invalid_token',
    })
  })

  test('série ou emitente ausentes, malformados ou repetidos são erro nomeado', () => {
    expect(parseOfficeGroupCommand('emitir 1601 série')).toMatchObject({
      kind: 'emit_invalid',
      reason: 'invalid_series',
    })
    expect(parseOfficeGroupCommand('emitir 1601 série abc')).toMatchObject({
      detail: 'abc',
      kind: 'emit_invalid',
      reason: 'invalid_series',
    })
    expect(parseOfficeGroupCommand('emitir 1601 série 1000')).toMatchObject({
      kind: 'emit_invalid',
      reason: 'invalid_series',
    })
    expect(parseOfficeGroupCommand('emitir 1601 emitente')).toMatchObject({
      kind: 'emit_invalid',
      reason: 'invalid_emitter',
    })
    expect(parseOfficeGroupCommand('emitir 1601 emitente 0')).toMatchObject({
      kind: 'emit_invalid',
      reason: 'invalid_emitter',
    })
    expect(parseOfficeGroupCommand('emitir 1601 emitente x')).toMatchObject({
      detail: 'x',
      kind: 'emit_invalid',
      reason: 'invalid_emitter',
    })
    expect(parseOfficeGroupCommand('emitir 1601 série 1 série 2')).toMatchObject({
      kind: 'emit_invalid',
      reason: 'duplicate_keyword',
    })
    expect(parseOfficeGroupCommand('emitir 1601 emitente 1 emitente 2')).toMatchObject({
      kind: 'emit_invalid',
      reason: 'duplicate_keyword',
    })
  })

  test('sobra de texto depois de série e emitente é erro, não é ignorada', () => {
    expect(parseOfficeGroupCommand('emitir 1601 série 1 por favor')).toMatchObject({
      kind: 'emit_invalid',
    })
  })
})

describe('sim <CÓDIGO>', () => {
  test('o código tem 4 caracteres do alfabeto e a caixa não importa', () => {
    expect(OFFICE_SHORT_CODE_ALPHABET).toBe('ABCDEFGHJKMNPQRSTUVWXYZ23456789')
    expect(parseOfficeGroupCommand('sim K7QX')).toEqual({ code: 'K7QX', kind: 'confirm' })
    expect(parseOfficeGroupCommand('SIM k7qx')).toEqual({ code: 'K7QX', kind: 'confirm' })
    expect(parseOfficeGroupCommand('Sim  k7qx.')).toEqual({ code: 'K7QX', kind: 'confirm' })
  })

  test('sim sem código pede o código', () => {
    expect(parseOfficeGroupCommand('sim')).toEqual({ kind: 'confirm_without_code' })
    expect(parseOfficeGroupCommand('SIM!')).toEqual({ kind: 'confirm_without_code' })
  })

  test('código fora do alfabeto ou do tamanho também pede o código', () => {
    for (const text of ['sim K7Q', 'sim K7QXA', 'sim K7Q0', 'sim K7QI', 'sim K7QL', 'sim K7QO']) {
      expect(parseOfficeGroupCommand(text)).toEqual({ kind: 'confirm_without_code' })
    }
  })

  test('sim com texto a mais não confirma', () => {
    expect(parseOfficeGroupCommand('sim K7QX pode emitir')).toEqual({ kind: 'help' })
  })
})

describe('faturar <CÓDIGO> <dias>', () => {
  test.each([7, 15, 30])('%i dias', (days) => {
    expect(parseOfficeGroupCommand(`faturar K7QX ${days}`)).toEqual({
      code: 'K7QX',
      dueDays: days,
      kind: 'bill',
    })
  })

  test('caixa, "dias" opcional e pontuação final', () => {
    expect(parseOfficeGroupCommand('FATURAR k7qx 15 dias.')).toEqual({
      code: 'K7QX',
      dueDays: 15,
      kind: 'bill',
    })
  })

  test('prazo fora de 7, 15 e 30, ausente ou não numérico', () => {
    for (const text of [
      'faturar K7QX 10',
      'faturar K7QX 0',
      'faturar K7QX 45',
      'faturar K7QX 15.5',
      'faturar K7QX -7',
      'faturar K7QX sete',
      'faturar K7QX',
    ]) {
      expect(parseOfficeGroupCommand(text)).toEqual({ kind: 'bill_invalid_days' })
    }
  })

  test('sem código válido é ajuda, nunca fatura', () => {
    for (const text of ['faturar', 'faturar 15', 'faturar K7 15', 'faturar K7QO 15']) {
      expect(parseOfficeGroupCommand(text)).toEqual({ kind: 'help' })
    }
  })
})

describe('cancelar [CÓDIGO]', () => {
  test('sem código cancela o pedido aberto de quem pediu', () => {
    expect(parseOfficeGroupCommand('cancelar')).toEqual({ kind: 'cancel' })
    expect(parseOfficeGroupCommand('CANCELAR.')).toEqual({ kind: 'cancel' })
  })

  test('com código', () => {
    expect(parseOfficeGroupCommand('cancelar k7qx')).toEqual({ code: 'K7QX', kind: 'cancel' })
  })

  test('código malformado é ajuda, não um cancelamento geral', () => {
    expect(parseOfficeGroupCommand('cancelar tudo')).toEqual({ kind: 'help' })
    expect(parseOfficeGroupCommand('cancelar K7')).toEqual({ kind: 'help' })
  })
})

describe('ajuda e texto livre', () => {
  test('ajuda', () => {
    expect(parseOfficeGroupCommand('ajuda')).toEqual({ kind: 'help' })
    expect(parseOfficeGroupCommand('AJUDA?')).toEqual({ kind: 'help' })
  })

  test('só marcou o bot: texto vazio vira ajuda', () => {
    expect(parseOfficeGroupCommand('')).toEqual({ kind: 'help' })
    expect(parseOfficeGroupCommand('   \n ')).toEqual({ kind: 'help' })
  })

  test('texto livre nunca muda estado', () => {
    for (const text of [
      'oi',
      'pode emitir as notas 1601 e 1602?',
      'emitirr 1601',
      'emitir1601',
      'faturarK7QX 15',
      'confirmo',
      'sim, pode',
      'ok',
      '1601',
    ]) {
      expect(parseOfficeGroupCommand(text)).toEqual({ kind: 'help' })
    }
  })
})
