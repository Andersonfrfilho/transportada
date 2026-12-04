/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  ProofExportRetryItem,
  ProofExportRetryOutcome,
  ProofExportRow,
} from './proofExport.validation'

export const PROOF_EXPORT_PAGE_SIZE = 20

export function proofExportPageCount(total: number, perPage: number): number {
  return Math.max(1, Math.ceil(total / perPage))
}

/** Só o que falhou ou expirou volta para a fila; o resto o servidor recusaria por item. */
export function isProofExportRetryable(row: ProofExportRow): boolean {
  return row.status === 'failed' || row.status === 'expired'
}

export function hasProofExportInProgress(rows: readonly ProofExportRow[]): boolean {
  return rows.some((row) => row.status === 'pending' || row.status === 'generating')
}

export type ProofExportRetrySummary = Readonly<Record<ProofExportRetryOutcome, number>>

export function summarizeProofExportRetries(
  items: readonly ProofExportRetryItem[],
): ProofExportRetrySummary {
  const summary = { not_found: 0, not_retryable: 0, requeued: 0 }
  for (const item of items) summary[item.outcome] += 1

  return summary
}
