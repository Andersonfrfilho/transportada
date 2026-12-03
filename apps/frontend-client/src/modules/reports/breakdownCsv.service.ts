/* Copyright (c) 2026 Ada Technology. MIT License. */
import { escapeCsvCell } from './deliveryReport.service'
import type { BreakdownTableData } from './breakdownTables.service'

/** Ponto e vírgula é o separador do Excel em português; célula com `;` ganha aspas. */
function escapeCell(value: string): string {
  const escaped = escapeCsvCell(value)
  return escaped.includes(';') && !escaped.startsWith('"') ? `"${escaped}"` : escaped
}

export function breakdownToCsv(table: BreakdownTableData): string {
  return [table.columns, ...table.rows].map((row) => row.map(escapeCell).join(';')).join('\r\n')
}
