/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

function readSource(relativePath: string): string {
  return readFileSync(new URL(`../../src/${relativePath}`, import.meta.url), 'utf8')
}

describe('pino do Resumo abre o detalhe da nota (spec 354 D2)', () => {
  test('o Resumo entrega a chave de acesso do pino ao alvo da aba Entregas', () => {
    const summary = readSource('modules/reports/Summary.page.tsx')

    expect(summary).toContain("onOpen({ accessKey, tab: 'deliveries' })")
  })

  test('a navegação carrega o alvo { tab, accessKey } e o consome uma vez', () => {
    const main = readSource('main.tsx')
    const header = readSource('components/PortalHeader.component.tsx')

    expect(header).toContain('export type PortalTarget')
    expect(main).toContain('initialAccessKey={target.accessKey')
    expect(main).toContain('onTargetConsumed')
  })

  test('a lista abre o alvo pelo mesmo caminho do mapa e avisa que consumiu', () => {
    const list = readSource('modules/deliveries/DeliveryList.page.tsx')

    expect(list).toContain('initialAccessKey')
    expect(list).toContain('openFromMap(initialAccessKey)')
    expect(list).toContain('onTargetConsumed()')
  })
})
