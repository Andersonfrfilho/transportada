/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

function readSource(relativePath: string): string {
  return readFileSync(new URL(`../../src/${relativePath}`, import.meta.url), 'utf8')
}

describe('Resumo sem vínculo (spec 354 D3)', () => {
  test('o componente compartilhado carrega o texto de conta sem vínculo', () => {
    const component = readSource('modules/shared/ContractorNotBound.component.tsx')

    expect(component).toContain('Este usuário não está ligado a um contratante.')
    expect(component).toContain('Peça à transportadora')
  })

  test('Resumo e lista de entregas usam o mesmo componente para CONTRACTOR_NOT_BOUND', () => {
    const summary = readSource('modules/reports/Summary.page.tsx')
    const list = readSource('modules/deliveries/DeliveryList.page.tsx')

    for (const page of [summary, list]) {
      expect(page).toContain('CONTRACTOR_NOT_BOUND')
      expect(page).toContain('<ContractorNotBound')
    }
    expect(list).not.toContain('Sua conta ainda não está ligada a um CNPJ')
  })

  test('o Resumo decide pelo código do erro antes da mensagem genérica', () => {
    const summary = readSource('modules/reports/Summary.page.tsx')

    expect(summary.indexOf('NOT_BOUND_CODE')).toBeGreaterThan(-1)
    expect(summary.indexOf('<ContractorNotBound')).toBeLessThan(
      summary.indexOf('Não foi possível carregar o resumo agora.'),
    )
  })
})
