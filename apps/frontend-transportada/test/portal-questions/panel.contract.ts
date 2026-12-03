/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  PORTAL_QUESTIONS_FAILURE,
  PortalQuestionsRequestError,
} from '../../src/modules/portal-questions/shared/portalQuestionsClient.service'
import {
  buildPortalQuestionGroupsTable,
  buildPortalQuestionRowsTable,
  buildPortalQuestionsCsv,
  fetchAllPortalQuestionGroups,
} from '../../src/modules/portal-questions/shared/portalQuestionsExport.service'
import {
  answerManyPortalQuestions,
  chunkPortalQuestionIds,
  collectGroupPendingIds,
  portalQuestionsPageCount,
  summarizePortalQuestionBulk,
} from '../../src/modules/portal-questions/shared/portalQuestionsPanel.service'
import type {
  PortalQuestionGroup,
  PortalQuestionRow,
} from '../../src/modules/portal-questions/shared/portalQuestions.types'

const ROW: PortalQuestionRow = {
  answer: null,
  answeredAt: null,
  askedAt: '2026-12-02T15:05:00.000Z',
  askerName: 'Maria',
  automationNote: null,
  contractorName: 'Contratante A',
  handledAt: null,
  id: 'q-1',
  status: 'pending',
  text: '=SOMA(A1) onde está "a" carga?',
}
const LABELS = {
  columnHeader: (column: string) => `col:${column}`,
  status: (status: string) => `st:${status}`,
}

function groupOf(signature: string, ids: readonly string[]): PortalQuestionGroup {
  return {
    count: ids.length,
    firstAskedAt: '2026-12-01T10:00:00.000Z',
    lastAskedAt: '2026-12-02T10:00:00.000Z',
    pendingCount: ids.length,
    pendingQuestionIds: ids,
    sampleText: signature,
    signature,
  }
}

describe('painel da fila de perguntas — regras puras (spec 354 T4.6)', () => {
  test('a contagem de páginas nunca é menor que 1', () => {
    expect(portalQuestionsPageCount(0, 20)).toBe(1)
    expect(portalQuestionsPageCount(41, 20)).toBe(3)
  })

  test('o resumo da ação em massa conta cada resultado, inclusive falha', () => {
    expect(
      summarizePortalQuestionBulk([
        { id: 'a', outcome: 'done' },
        { id: 'b', outcome: 'done' },
        { id: 'c', outcome: 'already_handled' },
        { id: 'd', outcome: 'not_found' },
        { id: 'e', outcome: 'failed' },
      ]),
    ).toEqual({ already_handled: 1, done: 2, failed: 1, not_found: 1 })
  })

  test('responder a várias: uma que outra pessoa já tratou não derruba as demais', async () => {
    const result = await answerManyPortalQuestions({
      answer: 'Chega amanhã.',
      answerOne: ({ id }) => {
        const failures: Readonly<Record<string, Error>> = {
          b: new PortalQuestionsRequestError(PORTAL_QUESTIONS_FAILURE.ALREADY_HANDLED),
          c: new PortalQuestionsRequestError(PORTAL_QUESTIONS_FAILURE.NOT_FOUND),
          d: new Error('rede'),
        }
        const failure = failures[id]
        return failure === undefined ? Promise.resolve() : Promise.reject(failure)
      },
      ids: ['a', 'b', 'c', 'd'],
    })
    expect(result).toEqual([
      { id: 'a', outcome: 'done' },
      { id: 'b', outcome: 'already_handled' },
      { id: 'c', outcome: 'not_found' },
      { id: 'd', outcome: 'failed' },
    ])
  })

  test('a ação de grupo junta os pendentes sem repetir e respeita o teto de 100 por chamada', () => {
    expect(collectGroupPendingIds([groupOf('x', ['1', '2']), groupOf('y', ['2', '3'])])).toEqual([
      '1',
      '2',
      '3',
    ])
    const ids = Array.from({ length: 250 }, (_, index) => String(index))
    expect(chunkPortalQuestionIds(ids).map((chunk) => chunk.length)).toEqual([100, 100, 50])
    expect(chunkPortalQuestionIds([])).toEqual([])
  })

  test('o CSV neutraliza fórmula, dobra aspas, usa 24 h e traz as colunas rotuladas', () => {
    const table = buildPortalQuestionRowsTable({ labels: LABELS, rows: [ROW] })
    const csv = buildPortalQuestionsCsv(table)
    expect(csv.startsWith('﻿"col:askedAt";"col:contractor"')).toBe(true)
    expect(csv).toContain('"\'=SOMA(A1) onde está ""a"" carga?"')
    expect(csv).toContain('"st:pending"')
    expect(table.rows[0]?.[0]).toMatch(/\d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}:\d{2}$/u)
    expect(table.rows[0]?.[0]).not.toMatch(/AM|PM/u)
  })

  test('a tabela agrupada exporta assunto, contagens e período', () => {
    const table = buildPortalQuestionGroupsTable({
      groups: [groupOf('onde carga', ['1', '2'])],
      labels: LABELS,
    })
    expect(table.columns.map((column) => column.header)).toEqual([
      'col:sampleText',
      'col:count',
      'col:pendingCount',
      'col:firstAskedAt',
      'col:lastAskedAt',
    ])
    expect(table.rows[0]?.slice(0, 3)).toEqual(['onde carga', 2, 2])
  })

  test('todos do filtro nos grupos: a primeira página diz o total e as demais saem juntas', async () => {
    const pages: number[] = []
    const groups = await fetchAllPortalQuestionGroups({
      list: (query) => {
        pages.push(query.page)
        return Promise.resolve({
          items: [groupOf(`g${query.page}`, ['1'])],
          page: query.page,
          perPage: query.perPage,
          total: 250,
        })
      },
      query: { from: '', page: 1, perPage: 20, search: '', status: '', to: '' },
    })
    expect(pages.sort()).toEqual([1, 2, 3])
    expect(groups.map((group) => group.signature)).toEqual(['g1', 'g2', 'g3'])
  })
})
