/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type {
  PeriodProof,
  ProofExportFilter,
  ProofLetterhead,
} from '../domain/contractor-proof-export.types.js'

export type ClaimedProofExport = {
  readonly attempt: number
  readonly companyId: string
  readonly filter: ProofExportFilter
  readonly id: string
  readonly maxAttempts: number
  readonly requestedByUserId: string
  /** Valor cru do banco: só `bound` com documentos vale; o resto o repositório recusa. */
  readonly scopeKind: string
  readonly scopeTaxIds: readonly string[]
}

export type ContractorProofExportRepositoryPort = {
  /** `undefined` quando o pedido não está devido: outro worker o tem, já terminou ou espera a próxima tentativa. */
  claim(params: {
    readonly claimOwner: string
    readonly companyId: string
    readonly exportId: string
    readonly leaseMs: number
    readonly now: Date
  }): Promise<ClaimedProofExport | undefined>
  findExporterName(params: { readonly userId: string }): Promise<string | undefined>
  findLetterhead(params: { readonly companyId: string }): Promise<ProofLetterhead>
  /** Uma nota a mais que o teto basta para saber se sobrou comprovante. */
  listProofs(params: {
    readonly claim: ClaimedProofExport
    readonly limit: number
    readonly now: Date
  }): Promise<readonly PeriodProof[]>
  markFailed(params: {
    readonly claimOwner: string
    readonly companyId: string
    readonly exportId: string
    readonly failureCode: string
    readonly now: Date
  }): Promise<void>
  markReady(params: {
    readonly claimOwner: string
    readonly companyId: string
    readonly exportId: string
    readonly now: Date
    readonly objectKey: string
    readonly sizeBytes: number
  }): Promise<void>
  /** Volta o pedido a `pending` com nova data e grava, na mesma transação, o evento que o acorda. */
  scheduleRetry(params: {
    readonly claimOwner: string
    readonly companyId: string
    readonly correlationId: string
    readonly exportId: string
    readonly nextAttemptAt: Date
    readonly now: Date
  }): Promise<void>
}
