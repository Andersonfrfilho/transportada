import { describe, expect, test } from 'bun:test'

import {
  chatAuthorizationView,
  companyLabel,
  formatPhone,
  formatTaxId,
  initialsOf,
  toPhoneDigits,
} from '../../src/modules/profile/shared/profileView.service'

describe('a página Meu perfil (spec 348 T10)', () => {
  test('sem foto, as iniciais são a primeira e a última palavra do nome', () => {
    expect(initialsOf('Marina Duarte')).toBe('MD')
    expect(initialsOf('Marina de Souza Duarte')).toBe('MD')
    expect(initialsOf('marina')).toBe('M')
    expect(initialsOf('')).toBe('U')
  })

  test('o documento numérico ganha pontuação e a outra forma segue como veio', () => {
    expect(formatTaxId('12345678000190')).toBe('12.345.678/0001-90')
    expect(formatTaxId('12345678901')).toBe('123.456.789-01')
    expect(formatTaxId('12ABC34501DE35')).toBe('12ABC34501DE35')
  })

  test('empresa sem nome no cadastro mostra o documento', () => {
    expect(companyLabel({ displayName: 'Padaria Real', taxId: '12345678000190' })).toBe(
      'Padaria Real',
    )
    expect(companyLabel({ displayName: '  ', taxId: '12345678000190' })).toBe('12.345.678/0001-90')
  })

  test('chat desconhecido some da tela em vez de afirmar autorização', () => {
    expect(chatAuthorizationView(null)).toBe('hidden')
    expect(chatAuthorizationView(true)).toBe('authorized')
    expect(chatAuthorizationView(false)).toBe('unauthorized')
  })

  test('o telefone vira só dígitos', () => {
    expect(toPhoneDigits('(16) 99999-0001')).toBe('16999990001')
  })

  test('o telefone guardado aparece no formato brasileiro', () => {
    expect(formatPhone('5516999990001')).toBe('(16) 99999-0001')
    expect(formatPhone('551632221234')).toBe('(16) 3222-1234')
    expect(formatPhone('abc')).toBe('abc')
  })
})
