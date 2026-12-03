/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
export type ContractorProofExportSweepResult = {
  /** Travado no limite de tentativas: terminou `failed`. */
  readonly abandoned: number
  readonly expired: number
  /** `pending` cuja mensagem se perdeu e que ganhou um evento novo. */
  readonly requeued: number
  /** Claim vencido que voltou a `pending`. */
  readonly resumed: number
}

export type ContractorProofExportSweepPort = {
  sweep(params: {
    readonly batchSize: number
    /** Apaga só o objeto do bucket privado; `key` já vem do pedido. */
    readonly deleteObject: (input: { readonly key: string }) => Promise<void>
    readonly now: Date
  }): Promise<ContractorProofExportSweepResult>
}
