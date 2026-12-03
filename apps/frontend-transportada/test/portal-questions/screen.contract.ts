/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import en from '../../src/modules/portal-questions/locales/portalQuestions.en.locale.json'
import pt from '../../src/modules/portal-questions/locales/portalQuestions.locale.json'
import {
  PORTAL_QUESTION_STATUSES,
  PORTAL_QUESTIONS_PERMISSION,
} from '../../src/modules/portal-questions/shared/portalQuestions.types'
import {
  canOpenWorkspace,
  resolveVisibleNavigationGroups,
  WORKSPACE_PERMISSIONS,
} from '../../src/modules/shared/workspaceAccess.service'

const MODULE = new URL('../../src/modules/portal-questions/', import.meta.url)
const read = (path: string): string => readFileSync(new URL(path, MODULE), 'utf8')
const MAIN = readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8')

function keysOf(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, child]) =>
    keysOf(child, prefix === '' ? key : `${prefix}.${key}`),
  )
}

describe('tela "Perguntas do portal" — permissão, rota e menu (spec 354 T4.6)', () => {
  test('a rota própria só abre com portal-questions.answer, nunca pela chave da configuração', () => {
    expect(WORKSPACE_PERMISSIONS['portal-questions']).toEqual(['portal-questions.answer'])
    expect(PORTAL_QUESTIONS_PERMISSION).toBe('portal-questions.answer')
    expect(
      canOpenWorkspace({ permissions: ['settings.manage'], workspace: 'portal-questions' }),
    ).toBe(false)
    expect(
      canOpenWorkspace({
        permissions: [PORTAL_QUESTIONS_PERMISSION],
        workspace: 'portal-questions',
      }),
    ).toBe(true)
  })

  test('o item de menu só aparece com a permissão, no grupo Operações', () => {
    const keys = (permissions: readonly string[]) =>
      resolveVisibleNavigationGroups(permissions).flatMap((group) =>
        group.items.map((item) => item.key),
      )
    expect(keys(['settings.manage', 'fleet.read'])).not.toContain('portal-questions')
    expect(keys([PORTAL_QUESTIONS_PERMISSION])).toContain('portal-questions')
    const operations = resolveVisibleNavigationGroups([PORTAL_QUESTIONS_PERMISSION]).find(
      (group) => group.key === 'operations',
    )
    expect(operations?.items.map((item) => item.href)).toEqual(['/perguntas-do-portal'])
  })

  test('a rota está ligada ao caminho, ao menu e à página preguiçosa', () => {
    expect(MAIN).toContain(
      "window.location.pathname === '/perguntas-do-portal') return 'portal-questions'",
    )
    expect(MAIN).toContain("case 'portal-questions':")
    expect(MAIN).toContain('PortalQuestionsPage')
  })

  test('a página checa a permissão antes de consultar e a consulta usa o mesmo `enabled`', () => {
    const page = read('pages/PortalQuestions.page.tsx')
    expect(page).toContain('PORTAL_QUESTIONS_PERMISSION')
    expect(page).toContain('enabled: canAnswer')
    expect(read('hooks/usePortalQuestions.hook.ts')).toContain('enabled: input.enabled')
  })
})

describe('tela "Perguntas do portal" — lista da casa (spec 354 T4.6)', () => {
  test('tabela zebrada, em cartões no celular, e alvo de toque de 44 px nos botões do diálogo', () => {
    const css = read('styles/portalQuestions.module.css')
    expect(css).toContain('.table tbody tr:nth-child(even)')
    expect(css).toContain('.table.stacked')
    expect(css).toContain('@media (min-width: 40rem)')
    expect(css).toContain('width: 100%;\n  height: 100%')
  })

  test('busca vem antes de tudo nos filtros e a lista tem total, paginação, exportar e ação em massa', () => {
    const filters = read('components/PortalQuestionsFilters.component.tsx')
    expect(filters.indexOf("t('filter.search')")).toBeLessThan(
      filters.indexOf("t('filter.status')"),
    )
    const page = read('pages/PortalQuestions.page.tsx')
    for (const piece of [
      "t('total'",
      'pageOf',
      'PortalQuestionsExportBar',
      'PortalQuestionsBulkBar',
    ]) {
      expect(page).toContain(piece)
    }
    const exportBar = read('components/PortalQuestionsExportBar.component.tsx')
    expect(exportBar).toContain("t('export.all')")
    expect(exportBar).toContain("t('export.page')")
    expect(exportBar).toContain("'csv' | 'excel'")
  })

  test('sem controle nativo de seleção ou data', () => {
    for (const file of [
      'components/PortalQuestionsFilters.component.tsx',
      'components/PortalQuestionsTable.component.tsx',
      'pages/PortalQuestions.page.tsx',
    ]) {
      expect(read(file)).not.toMatch(/<select\b|type="date"|type="checkbox"|type="number"/u)
    }
  })
})

describe('tela "Perguntas do portal" — textos', () => {
  test('pt-BR e en têm as mesmas chaves e toda situação tem rótulo', () => {
    expect(keysOf(en).sort()).toEqual(keysOf(pt).sort())
    for (const status of PORTAL_QUESTION_STATUSES) {
      expect(Object.keys(pt.statusValue)).toContain(status)
      expect(Object.keys(en.statusValue)).toContain(status)
    }
  })
})
