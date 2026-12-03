/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  CSV_BYTE_ORDER_MARK,
  CSV_FIELD_SEPARATOR,
  CSV_LINE_SEPARATOR,
  escapeCsvField,
} from '@/modules/shared/csv.service'
import type {
  SpreadsheetCellValue,
  SpreadsheetColumn,
} from '@/modules/shared/spreadsheet/spreadsheetLayout.service'

import type {
  PortalQuestionPage,
  PortalQuestionGroup,
  PortalQuestionRow,
} from './portalQuestions.types'
import type { PortalQuestionsListQuery } from './portalQuestionsClient.service'

export const PORTAL_QUESTIONS_CSV_MEDIA_TYPE = 'text/csv;charset=utf-8'
export const PORTAL_QUESTIONS_EXPORT_FETCH_PAGE_SIZE = 100
export const PORTAL_QUESTIONS_EXPORT_MAX_ROWS = 5_000

export const PORTAL_QUESTION_EXPORT_COLUMNS = [
  'askedAt',
  'contractor',
  'asker',
  'text',
  'status',
  'answer',
  'handledAt',
] as const
export type PortalQuestionExportColumn = (typeof PORTAL_QUESTION_EXPORT_COLUMNS)[number]

export const PORTAL_QUESTION_GROUP_EXPORT_COLUMNS = [
  'sampleText',
  'count',
  'pendingCount',
  'firstAskedAt',
  'lastAskedAt',
] as const
export type PortalQuestionGroupExportColumn = (typeof PORTAL_QUESTION_GROUP_EXPORT_COLUMNS)[number]

export type PortalQuestionExportTable = Readonly<{
  columns: readonly SpreadsheetColumn[]
  rows: readonly (readonly SpreadsheetCellValue[])[]
}>

const ROW_LAYOUT: Readonly<Record<PortalQuestionExportColumn, Omit<SpreadsheetColumn, 'header'>>> =
  {
    answer: { width: 48 },
    askedAt: { width: 20 },
    asker: { width: 26 },
    contractor: { width: 32 },
    handledAt: { width: 20 },
    status: { width: 16 },
    text: { width: 56 },
  }

const GROUP_LAYOUT: Readonly<
  Record<PortalQuestionGroupExportColumn, Omit<SpreadsheetColumn, 'header'>>
> = {
  count: { align: 'right', format: '0', width: 14 },
  firstAskedAt: { width: 20 },
  lastAskedAt: { width: 20 },
  pendingCount: { align: 'right', format: '0', width: 14 },
  sampleText: { width: 64 },
}

/** 24 h, fuso do navegador (pt-BR). */
export function formatPortalQuestionDateTime(value: string | null): string {
  if (value === null) return ''
  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('pt-BR', { hour12: false })
}

export type PortalQuestionExportLabels = Readonly<{
  columnHeader: (column: PortalQuestionExportColumn | PortalQuestionGroupExportColumn) => string
  status: (status: PortalQuestionRow['status']) => string
}>

export function buildPortalQuestionRowsTable(
  input: Readonly<{ labels: PortalQuestionExportLabels; rows: readonly PortalQuestionRow[] }>,
): PortalQuestionExportTable {
  const cells = (row: PortalQuestionRow): Readonly<Record<PortalQuestionExportColumn, string>> => ({
    answer: row.answer ?? row.automationNote ?? '',
    askedAt: formatPortalQuestionDateTime(row.askedAt),
    asker: row.askerName ?? '',
    contractor: row.contractorName ?? '',
    handledAt: formatPortalQuestionDateTime(row.handledAt),
    status: input.labels.status(row.status),
    text: row.text,
  })

  return {
    columns: PORTAL_QUESTION_EXPORT_COLUMNS.map((column) => ({
      ...ROW_LAYOUT[column],
      header: input.labels.columnHeader(column),
    })),
    rows: input.rows.map((row) =>
      PORTAL_QUESTION_EXPORT_COLUMNS.map((column) => cells(row)[column]),
    ),
  }
}

export function buildPortalQuestionGroupsTable(
  input: Readonly<{ groups: readonly PortalQuestionGroup[]; labels: PortalQuestionExportLabels }>,
): PortalQuestionExportTable {
  const cells = (
    group: PortalQuestionGroup,
  ): Readonly<Record<PortalQuestionGroupExportColumn, SpreadsheetCellValue>> => ({
    count: group.count,
    firstAskedAt: formatPortalQuestionDateTime(group.firstAskedAt),
    lastAskedAt: formatPortalQuestionDateTime(group.lastAskedAt),
    pendingCount: group.pendingCount,
    sampleText: group.sampleText,
  })

  return {
    columns: PORTAL_QUESTION_GROUP_EXPORT_COLUMNS.map((column) => ({
      ...GROUP_LAYOUT[column],
      header: input.labels.columnHeader(column),
    })),
    rows: input.groups.map((group) =>
      PORTAL_QUESTION_GROUP_EXPORT_COLUMNS.map((column) => cells(group)[column]),
    ),
  }
}

export function buildPortalQuestionsCsv(table: PortalQuestionExportTable): string {
  const header = table.columns.map((column) => escapeCsvField(column.header))
  const lines = table.rows.map((cells) =>
    cells.map((cell) => escapeCsvField(String(cell))).join(CSV_FIELD_SEPARATOR),
  )

  return `${CSV_BYTE_ORDER_MARK}${[header.join(CSV_FIELD_SEPARATOR), ...lines].join(CSV_LINE_SEPARATOR)}${CSV_LINE_SEPARATOR}`
}

/** Todos os grupos do filtro: a primeira página diz o total e as demais saem juntas, até o teto. */
export async function fetchAllPortalQuestionGroups(
  input: Readonly<{
    list: (query: PortalQuestionsListQuery) => Promise<PortalQuestionPage<PortalQuestionGroup>>
    query: PortalQuestionsListQuery
  }>,
): Promise<readonly PortalQuestionGroup[]> {
  const base = { ...input.query, perPage: PORTAL_QUESTIONS_EXPORT_FETCH_PAGE_SIZE }
  const first = await input.list({ ...base, page: 1 })
  const lastPage = Math.ceil(Math.min(first.total, PORTAL_QUESTIONS_EXPORT_MAX_ROWS) / base.perPage)
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, lastPage - 1) }, (_, index) =>
      input.list({ ...base, page: index + 2 }),
    ),
  )

  return [...first.items, ...rest.flatMap((page) => page.items)]
}
