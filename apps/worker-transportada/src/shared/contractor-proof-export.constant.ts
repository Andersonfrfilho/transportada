/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (ADR-0119): cópia por valor de `api-transportada/src/shared/contractor-proof-export.constant.ts`,
 * cobrada por `test/contractor-proof-export-parity.contract.ts`.
 */

export const CONTRACTOR_PROOF_EXPORT_STATUS = {
  expired: 'expired',
  failed: 'failed',
  generating: 'generating',
  pending: 'pending',
  ready: 'ready',
} as const
export type ContractorProofExportStatus =
  (typeof CONTRACTOR_PROOF_EXPORT_STATUS)[keyof typeof CONTRACTOR_PROOF_EXPORT_STATUS]

export const CONTRACTOR_PROOF_EXPORT_SCOPE_KIND = { bound: 'bound' } as const
export type ContractorProofExportScopeKind =
  (typeof CONTRACTOR_PROOF_EXPORT_SCOPE_KIND)[keyof typeof CONTRACTOR_PROOF_EXPORT_SCOPE_KIND]

export const CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT = { requested: 'requested' } as const
export type ContractorProofExportOutboxEvent =
  (typeof CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT)[keyof typeof CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT]

export const CONTRACTOR_PROOF_EXPORT_MAX_PROOFS = 100
export const CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES = 5000
export const CONTRACTOR_PROOF_EXPORT_RETENTION_DAYS = 7
export const CONTRACTOR_PROOF_EXPORT_MAX_ATTEMPTS = 5
export const CONTRACTOR_PROOF_EXPORT_OBJECT_PREFIX = 'contractor-proof-exports'

/** Só do worker: vida do claim, espera entre tentativas e cadência da varredura de recuperação. */
export const CONTRACTOR_PROOF_EXPORT_CLAIM_LEASE_MS = 10 * 60 * 1000
export const CONTRACTOR_PROOF_EXPORT_RETRY_BASE_DELAY_MS = 30 * 1000
export const CONTRACTOR_PROOF_EXPORT_SWEEP_INTERVAL_MS = 60 * 1000
export const CONTRACTOR_PROOF_EXPORT_STALE_PENDING_MS = 15 * 60 * 1000
export const CONTRACTOR_PROOF_EXPORT_SWEEP_BATCH = 20

export const CONTRACTOR_PROOF_EXPORT_FAILURE = {
  abandoned: 'GENERATION_ABANDONED',
  exhausted: 'GENERATION_FAILED',
  invalidScope: 'INVALID_SCOPE',
  noProofs: 'NO_PROOFS',
  tooLarge: 'PDF_TOO_LARGE',
} as const
