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

import type { ProofExportListQuery } from './proofExportClient.service'
import type { ProofExportPage, ProofExportRow } from './proofExport.validation'

export const PROOF_EXPORT_COLUMNS = [
  'requestedAt',
  'contractor',
  'requester',
  'status',
  'proofCount',
  'reason',
] as const
export type ProofExportColumn = (typeof PROOF_EXPORT_COLUMNS)[number]

export const PROOF_EXPORT_CSV_FILE_NAME = 'pdfs-do-portal.csv'
export const PROOF_EXPORT_EXCEL_FILE_NAME = 'pdfs-do-portal.xlsx'
export const PROOF_EXPORT_CSV_MEDIA_TYPE = 'text/csv;charset=utf-8'

/** O servidor limita a página a 100; "todos do filtro" junta páginas até este teto. */
export const PROOF_EXPORT_FETCH_PAGE_SIZE = 100
export const PROOF_EXPORT_MAX_ROWS = 5_000

export type ProofExportLabels = Readonly<{
  header: Readonly<Record<ProofExportColumn, string>>
  reason: (row: ProofExportRow) => string
  status: (row: ProofExportRow) => string
}>

const COLUMN_LAYOUT: Readonly<Record<ProofExportColumn, Omit<SpreadsheetColumn, 'header'>>> = {
  contractor: { width: 32 },
  proofCount: { align: 'right', format: '0', width: 14 },
  reason: { width: 36 },
  requestedAt: { width: 20 },
  requester: { width: 26 },
  status: { width: 14 },
}

function formatRequestedAt(value: string): string {
  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('pt-BR', { hour12: false })
}

function readCell(
  input: Readonly<{ column: ProofExportColumn; labels: ProofExportLabels; row: ProofExportRow }>,
): SpreadsheetCellValue {
  const { column, labels, row } = input
  if (column === 'requestedAt') return formatRequestedAt(row.createdAt)
  if (column === 'contractor') return row.contractorNames ?? ''
  if (column === 'requester') return row.requesterName ?? ''
  if (column === 'status') return labels.status(row)
  if (column === 'proofCount') return row.proofCount

  return labels.reason(row)
}

export function buildProofExportColumns(
  header: Readonly<Record<ProofExportColumn, string>>,
): readonly SpreadsheetColumn[] {
  return PROOF_EXPORT_COLUMNS.map((column) => ({
    ...COLUMN_LAYOUT[column],
    header: header[column],
  }))
}

export function buildProofExportRows(
  input: Readonly<{ labels: ProofExportLabels; rows: readonly ProofExportRow[] }>,
): readonly (readonly SpreadsheetCellValue[])[] {
  return input.rows.map((row) =>
    PROOF_EXPORT_COLUMNS.map((column) => readCell({ column, labels: input.labels, row })),
  )
}

export function buildProofExportCsv(
  input: Readonly<{ labels: ProofExportLabels; rows: readonly ProofExportRow[] }>,
): string {
  const header = PROOF_EXPORT_COLUMNS.map((column) => escapeCsvField(input.labels.header[column]))
  const lines = buildProofExportRows(input).map((cells) =>
    cells.map((cell) => escapeCsvField(String(cell))).join(CSV_FIELD_SEPARATOR),
  )

  return `${CSV_BYTE_ORDER_MARK}${[header.join(CSV_FIELD_SEPARATOR), ...lines].join(CSV_LINE_SEPARATOR)}${CSV_LINE_SEPARATOR}`
}

/** Todas as linhas do filtro: a primeira página diz o total e as demais saem juntas, até o teto. */
export async function fetchAllProofExportRows(
  input: Readonly<{
    list: (query: ProofExportListQuery) => Promise<ProofExportPage>
    query: ProofExportListQuery
  }>,
): Promise<readonly ProofExportRow[]> {
  const base = { ...input.query, perPage: PROOF_EXPORT_FETCH_PAGE_SIZE }
  const first = await input.list({ ...base, page: 1 })
  const lastPage = Math.ceil(Math.min(first.total, PROOF_EXPORT_MAX_ROWS) / base.perPage)
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, lastPage - 1) }, (_, index) =>
      input.list({ ...base, page: index + 2 }),
    ),
  )

  return [...first.rows, ...rest.flatMap((page) => page.rows)]
}
