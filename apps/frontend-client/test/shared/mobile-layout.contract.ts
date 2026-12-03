/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const CSS = read('src/styles/index.css')
const MOBILE = CSS.slice(CSS.indexOf('Celular primeiro (spec 354 T6.9)'))

describe('layout no celular (spec 354 T6.9)', () => {
  test('todo controle tem 44 px de altura no celular, pelo token de alvo de toque; a altura compacta volta em 640 px', () => {
    expect(CSS).toMatch(/--touch-target:\s*2\.75rem;/)
    expect(MOBILE).toMatch(/:root\s*{\s*--control-height-compact:\s*var\(--touch-target\)/)
    expect(MOBILE).toMatch(
      /@media \(min-width: 40rem\)\s*{\s*:root\s*{\s*--control-height-compact:\s*var\(--field-height-compact\)/,
    )
    expect(MOBILE).toMatch(/\.ui-button-size-sm\s*{\s*min-width:\s*var\(--touch-target\)/)
  })

  test('as ações da conta e as abas têm 8 px entre si', () => {
    expect(CSS).toMatch(/\.portal-header__account\s*{[^}]*gap:\s*var\(--space-2\)/)
    expect(CSS).toMatch(/\.portal-header__tabs\s*{[^}]*gap:\s*var\(--space-2\)/)
  })

  test('ocorrências por tipo empilha e o texto quebra; a grade de relatório não passa da tela', () => {
    expect(CSS).toMatch(/\.occurrence-type\s*{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/)
    expect(CSS).toMatch(
      /@media \(min-width: 40rem\)\s*{\s*\.occurrence-type\s*{\s*grid-template-columns:\s*minmax\(10rem/,
    )
    expect(CSS).toContain('minmax(min(22rem, 100%), 1fr)')
  })

  test('o balão fechado do tooltip sai do layout e não alarga a página', () => {
    const css = read('src/components/ui/tooltip.module.css')
    expect(css).toMatch(/\.bubble\s*{[^}]*display:\s*none/)
    expect(css).toMatch(/\.bubble\[data-open='true'\]\s*{\s*display:\s*block/)
  })

  test('as listas viram cartões com rótulo em cada linha: entregas, clientes atendidos e relatórios', () => {
    expect(MOBILE).toContain('.ui-table--cards')
    expect(MOBILE).toContain('content: attr(data-label)')
    for (const file of [
      'src/modules/deliveries/DeliveryTable.component.tsx',
      'src/modules/recommendations/ServedRecipientsTable.component.tsx',
      'src/modules/reports/BreakdownTable.component.tsx',
    ]) {
      const source = read(file)
      expect(source).toContain('ui-table--cards')
      expect(source).toContain('data-label')
    }
  })
})
