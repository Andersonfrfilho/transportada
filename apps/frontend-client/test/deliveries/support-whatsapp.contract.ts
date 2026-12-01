/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import {
  buildSupportWhatsappLink,
  buildSupportWhatsappText,
} from '../../src/modules/deliveries/shared/supportWhatsapp.service'
import { toSupport } from '../../src/modules/shared/portalResponse.validation'

describe('botão de WhatsApp da empresa (spec 348 T5)', () => {
  test('o texto leva só o número da nota e a série', () => {
    expect(buildSupportWhatsappText({ number: '48213', series: '1' })).toBe(
      'Olá, sobre a nota 48213/1.',
    )
    expect(buildSupportWhatsappText({ number: '48213', series: '' })).toBe(
      'Olá, sobre a nota 48213.',
    )
  })

  test('o link usa o número da empresa e o texto codificado', () => {
    const link = buildSupportWhatsappLink({
      number: '48213',
      series: '1',
      whatsapp: '5516999998888',
    })

    expect(link).toBe(
      `https://wa.me/5516999998888?text=${encodeURIComponent('Olá, sobre a nota 48213/1.')}`,
    )
  })

  test('sem número configurado não há link, e o botão some', () => {
    expect(buildSupportWhatsappLink({ number: '1', series: '1', whatsapp: null })).toBeNull()
    expect(buildSupportWhatsappLink({ number: '1', series: '1', whatsapp: '' })).toBeNull()
  })

  test('a leitura da resposta recusa número que não é de 12 ou 13 dígitos', () => {
    expect(toSupport({ data: { whatsapp: '5516999998888' } })).toEqual({
      whatsapp: '5516999998888',
    })
    expect(toSupport({ data: { whatsapp: '16 99999-8888' } })).toEqual({ whatsapp: null })
    expect(toSupport({ data: { whatsapp: 'abc' } })).toEqual({ whatsapp: null })
    expect(toSupport({ data: { whatsapp: null } })).toEqual({ whatsapp: null })
    expect(toSupport(null)).toEqual({ whatsapp: null })
  })

  test('a tela só desenha o botão com link, e abre em aba nova sem referrer', () => {
    const page = readFileSync(
      new URL('../../src/modules/deliveries/DeliveryDetail.component.tsx', import.meta.url),
      'utf8',
    )

    expect(page).toContain('whatsappLink !== null')
    expect(page).toContain('rel="noopener noreferrer"')
  })
})
