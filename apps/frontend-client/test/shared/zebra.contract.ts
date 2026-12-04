/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Glob } from 'bun'
import { describe, expect, test } from 'bun:test'

/**
 * Regra do dono (03/12/2026): lista de dados é sempre zebrada. A zebra mora no componente base, por token da paleta, e
 * não tabela a tabela — medido no Resumo de staging, nenhuma tabela alternava o tom.
 */

const APPLICATION_ROOT = new URL('../..', import.meta.url)

function readApplicationFile(filePath: string): Promise<string> {
  return Bun.file(new URL(filePath, APPLICATION_ROOT)).text()
}

describe('zebra das listas do portal', () => {
  test('o tom da zebra é um token da paleta, sem cor solta', async () => {
    const stylesheet = await readApplicationFile('src/styles/index.css')
    const declaration = /--zebra-row-background:\s*([^;]+);/u.exec(stylesheet)

    expect(declaration?.[1]).toBe('color-mix(in srgb, var(--color-slate) 7%, transparent)')
    expect(
      stylesheet.match(/background: var\(--zebra-row-background\)/gu)?.length,
    ).toBeGreaterThanOrEqual(4)
  })

  test.each([
    ['.ui-table:not(.data-table) tbody tr:nth-child(even) td'],
    ['.data-table tbody tr:nth-child(even of .data-table__row) td'],
    ['.report-table .panel__row:nth-child(even)'],
    ['.occurrence-types > .occurrence-type:nth-child(even)'],
    ['.stage-times > .stage-time:nth-child(even)'],
    ['.assistant-questions > li:nth-child(even)'],
  ])('alterna o tom em %s', async (selector) => {
    const stylesheet = await readApplicationFile('src/styles/index.css')
    const start = stylesheet.indexOf(selector)

    expect(start).toBeGreaterThan(-1)
    const rule = stylesheet.slice(start, stylesheet.indexOf('}', start))
    expect(rule).toContain('background: var(--zebra-row-background)')
  })

  test('toda tabela do portal usa a classe base ui-table, que carrega a zebra', async () => {
    const offenders: string[] = []
    for await (const file of new Glob('src/**/*.tsx').scan({
      cwd: new URL(APPLICATION_ROOT).pathname,
    })) {
      const source = await readApplicationFile(file)
      for (const match of source.matchAll(/<table\b([^>]*)>/gu)) {
        if (!(match[1] ?? '').includes('ui-table')) offenders.push(file)
      }
    }

    expect(offenders).toEqual([])
  })
})
