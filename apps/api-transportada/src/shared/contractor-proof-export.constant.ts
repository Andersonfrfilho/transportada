/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (ADR-0119): os valores do pedido de PDF de comprovantes do portal. Mora em `shared/`
 * porque o schema (CHECKs) e o domínio leem a mesma lista; o worker tem cópia por valor, cobrada por
 * contrato de paridade.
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
export const CONTRACTOR_PROOF_EXPORT_STATUSES = Object.values(CONTRACTOR_PROOF_EXPORT_STATUS)

/** Estados que ocupam a chave de idempotência: o pedido repetido devolve o que já existe. */
export const CONTRACTOR_PROOF_EXPORT_ACTIVE_STATUSES = [
  CONTRACTOR_PROOF_EXPORT_STATUS.pending,
  CONTRACTOR_PROOF_EXPORT_STATUS.generating,
  CONTRACTOR_PROOF_EXPORT_STATUS.ready,
] as const

export const CONTRACTOR_PROOF_EXPORT_SCOPE_KIND = { bound: 'bound' } as const
export type ContractorProofExportScopeKind =
  (typeof CONTRACTOR_PROOF_EXPORT_SCOPE_KIND)[keyof typeof CONTRACTOR_PROOF_EXPORT_SCOPE_KIND]
export const CONTRACTOR_PROOF_EXPORT_SCOPE_KINDS = Object.values(CONTRACTOR_PROOF_EXPORT_SCOPE_KIND)

/** Pedidos `pending`/`generating` de um mesmo usuário: cada um ocupa o worker e o bucket até terminar. */
export const CONTRACTOR_PROOF_EXPORT_MAX_IN_FLIGHT_PER_USER = 3

export const CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT = { requested: 'requested' } as const
export type ContractorProofExportOutboxEvent =
  (typeof CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT)[keyof typeof CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT]
export const CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENTS = Object.values(
  CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT,
)

/** Cada foto entra no PDF a ~200 KB no pior caso medido; 100 cabem folgados nos 25 MB do bucket (evidence.md, T1.x). */
export const CONTRACTOR_PROOF_EXPORT_MAX_PROOFS = 100

/** Quanto o arquivo pronto fica no bucket privado antes de expirar. */
export const CONTRACTOR_PROOF_EXPORT_RETENTION_DAYS = 7

/** Vida do link assinado de download. */
export const CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS = 300

export const CONTRACTOR_PROOF_EXPORT_MAX_ATTEMPTS = 5

/** Quantos pedidos recentes o portal lista por usuário. */
export const CONTRACTOR_PROOF_EXPORT_LIST_LIMIT = 20

export const CONTRACTOR_PROOF_EXPORT_OBJECT_PREFIX = 'contractor-proof-exports'
