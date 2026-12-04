/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

/**
 * Spec 348 T2c (ADR-0050 §6): o portal copia por valor tokens e componentes do painel, e cópia que
 * diverge em silêncio é o defeito de forma deste repositório. Este contrato lê os dois lados.
 */

const APPS = new URL('../../../', import.meta.url)

function read(path: string): Promise<string> {
  return Bun.file(new URL(path, APPS)).text()
}

function readBlock(css: string, opening: string): string {
  const start = css.indexOf(opening)
  if (start < 0) throw new Error(`bloco ausente: ${opening}`)
  return css.slice(start, css.indexOf('\n}', start))
}

function readTokens(block: string, names: readonly string[]): Record<string, string | undefined> {
  return Object.fromEntries(
    names.map((name) => [name, new RegExp(`${name}:\\s*([^;]+);`).exec(block)?.[1]?.trim()]),
  )
}

const THEME_TOKENS = [
  '--color-alert',
  '--color-asphalt',
  '--color-copper',
  '--color-fog',
  '--color-graphite',
  '--color-ready',
  '--color-slate',
  '--color-slate-muted',
  '--color-ink-on-accent',
  '--color-ready-ink',
  '--color-copper-ink',
  '--color-slate-ink',
  '--color-alert-ink',
  '--color-bubble-out',
  '--color-bubble-contractor',
  '--color-bubble-driver',
] as const

describe('design system do portal', () => {
  test('os tokens dos dois temas têm o mesmo valor do painel', async () => {
    const panel = await read('frontend-transportada/src/styles/index.css')
    const portal = await read('frontend-client/src/styles/index.css')

    for (const opening of [':root {', ":root[data-theme='light'] {"]) {
      const expected = readTokens(readBlock(panel, opening), THEME_TOKENS)
      const actual = readTokens(readBlock(portal, opening), THEME_TOKENS)
      for (const name of THEME_TOKENS) {
        if (expected[name] === undefined) continue
        expect(`${opening} ${name} ${actual[name]}`).toBe(`${opening} ${name} ${expected[name]}`)
      }
    }
  })

  test('as duas portas do tema claro (botão e sistema) trazem os mesmos valores', async () => {
    const portal = await read('frontend-client/src/styles/index.css')
    const chosen = readTokens(readBlock(portal, ":root[data-theme='light'] {"), THEME_TOKENS)
    const system = readTokens(readBlock(portal, "  :root:not([data-theme='dark']) {"), THEME_TOKENS)
    expect(system).toEqual(chosen)
  })

  test('os componentes de ui copiados são idênticos aos do painel', async () => {
    for (const file of [
      'button.tsx',
      'icon.tsx',
      'select.tsx',
      'select.service.ts',
      'filter-pills.tsx',
      'count-badge.tsx',
      'badge.tsx',
      'progress.tsx',
      'skeleton.tsx',
    ]) {
      expect(await read(`frontend-client/src/components/ui/${file}`)).toBe(
        await read(`frontend-transportada/src/components/ui/${file}`),
      )
    }
  })

  test('o selo de situação não quebra linha e tem a variante de perigo nas duas apps', async () => {
    for (const path of ['frontend-client', 'frontend-transportada']) {
      const css = await read(`${path}/src/styles/index.css`)
      const base = css.slice(css.indexOf('.ui-badge {'), css.indexOf('.ui-badge-default'))
      expect(base).toContain('white-space: nowrap')
      expect(css).toContain('.ui-badge-danger {')
    }
  })

  test('o campo do login declara fundo, borda e cor nas duas apps (sem o cinza nativo)', async () => {
    for (const path of [
      'frontend-transportada/src/modules/identity/styles/loginIdentifier.module.css',
      'frontend-client/src/modules/shared/loginIdentifier.module.css',
    ]) {
      const css = await read(path)
      const field = readBlock(css, '.field input {')
      expect(field).toContain('background:')
      expect(field).toContain('border:')
      expect(field).toContain('color:')
    }
  })

  test('o portal passa os textos em português à conversa do participante', async () => {
    const source = await read(
      'frontend-client/src/modules/occurrences/OccurrenceParticipantConversation.component.tsx',
    )
    expect(source).toContain('labels={participantLabels}')
    const labels = JSON.parse(
      await read('frontend-client/src/modules/occurrences/shared/participantLabels.locale.json'),
    ) as Record<string, string>
    expect(labels['messageInputPlaceholder']).not.toMatch(/Write a message/)
    expect(labels['send']).toBe('Enviar')
  })
})
