/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.5: o grupo do escritório só vale em produção se o `main.ts` o monta. Esquecer uma das três ligações apaga o
 * recurso sem derrubar teste nenhum: o inbound do Evolution sem `officeGroups` trata o grupo cadastrado como desconhecido, e a
 * liquidação sem `officeGroups` nunca oferece a fatura. No molde de `trip-delivery-deadline-wiring.contract.ts`.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

const source = readFileSync(new URL('../../src/main.ts', import.meta.url), 'utf8')

function count(needle: string): number {
  return source.split(needle).length - 1
}

describe('fiação do grupo do escritório em main.ts (spec 355 T4.5)', () => {
  test('a composição existe uma vez só, com os casos de uso reais da 144 (a mesma confirmação do canal Meta)', () => {
    expect(count('composeOfficeGroup({')).toBe(1)
    const start = source.indexOf('composeOfficeGroup({')
    const block = source.slice(start, start + 900)
    expect(block).toContain('confirmation: whatsappSelectionConfirmation')
    expect(block).toContain('preview: whatsappPreviewDependencies')
    expect(block).toContain('billing: whatsappBilling')
  })

  test('a liquidação recebe o cadastro do grupo', () => {
    const start = source.indexOf('createSettleWhatsAppCommandUseCase({')
    expect(source.slice(start, start + 700)).toContain('officeGroups: whatsappOfficeGroup')
  })

  test('o inbound do Evolution recebe as portas do grupo, com o mesmo envio de grupo do pacer (groupReplies)', () => {
    expect(count('createOfficeGroupInboundPorts(')).toBe(1)
    const start = source.indexOf('createOfficeGroupInboundPorts(')
    const block = source.slice(start, start + 400)
    expect(block).toContain('claimMessage')
    expect(block).toContain('groupReplies.send')
  })

  test('nenhuma chave nova de ambiente: o recurso vale só para grupo cadastrado e ligado', () => {
    expect(source).not.toMatch(/OFFICE_GROUP\w*ENABLED/)
  })
})
