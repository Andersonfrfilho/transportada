/* Copyright (c) 2026 Ada Technology. MIT License. */

export const PROOF_EXPORT_STATUSES = [
  'pending',
  'generating',
  'ready',
  'failed',
  'expired',
] as const

export type ProofExportStatus = (typeof PROOF_EXPORT_STATUSES)[number]

export type ProofExportRow = Readonly<{
  contractorNames: string | null
  createdAt: string
  expiresAt: string | null
  failureCode: string | null
  id: string
  proofCount: number
  readyAt: string | null
  requesterName: string | null
  status: ProofExportStatus
}>

export type ProofExportPage = Readonly<{
  page: number
  perPage: number
  rows: readonly ProofExportRow[]
  total: number
}>

export const PROOF_EXPORT_RETRY_OUTCOMES = ['requeued', 'not_retryable', 'not_found'] as const

export type ProofExportRetryOutcome = (typeof PROOF_EXPORT_RETRY_OUTCOMES)[number]

export type ProofExportRetryItem = Readonly<{
  id: string
  newId: string | null
  outcome: ProofExportRetryOutcome
}>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

export function isProofExportStatus(value: unknown): value is ProofExportStatus {
  return PROOF_EXPORT_STATUSES.some((status) => status === value)
}

export function isProofExportRow(value: unknown): value is ProofExportRow {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.proofCount === 'number' &&
    isNullableString(value.expiresAt) &&
    isNullableString(value.failureCode) &&
    isNullableString(value.readyAt) &&
    isNullableString(value.contractorNames) &&
    isNullableString(value.requesterName) &&
    isProofExportStatus(value.status)
  )
}

export function isProofExportRetryItem(value: unknown): value is ProofExportRetryItem {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    isNullableString(value.newId) &&
    PROOF_EXPORT_RETRY_OUTCOMES.some((outcome) => outcome === value.outcome)
  )
}
