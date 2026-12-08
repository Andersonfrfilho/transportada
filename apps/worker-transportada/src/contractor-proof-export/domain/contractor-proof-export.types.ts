/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
export type ProofKind = 'cargo' | 'photo' | 'signature'

export type ProofObject = {
  readonly bucket: string
  readonly mimeType: string
  readonly objectKey: string
}

export type ProofNote = {
  readonly deliveredAt: Date | null
  readonly nfeDocumentId: string
  readonly number: string
  readonly recipientName: string | null
  readonly returnedAt: Date | null
  readonly series: string
}

export type PeriodProof = {
  readonly createdAt: Date
  readonly kind: ProofKind
  readonly nfeDocumentId: string
  readonly note: ProofNote
  readonly original: ProofObject
}

export type ProofLetterhead = {
  readonly legalName: string
  readonly logoBytes: Uint8Array | undefined
  readonly taxLine: string
}

export type ProofPdfBlock = {
  readonly image: ProofObject
  readonly infoLines: readonly string[]
}

/** O recorte gravado no pedido: o worker não resolve vínculo nem período, só repete o que foi pedido. */
export type ProofExportFilter = {
  /** Condições avançadas E/OU gravadas pela API; o worker as valida de novo antes de montar o SQL. */
  readonly advanced?: unknown
  /** Lote (1, 2, …) de `batchSize` comprovantes na ordem do filtro; ausente = o filtro inteiro, com o teto de sempre. */
  readonly batch?: number | undefined
  readonly batchSize?: number | undefined
  readonly from: Date
  readonly numberFrom?: number | undefined
  readonly numberTo?: number | undefined
  readonly search: string | undefined
  readonly status: string | undefined
  readonly until: Date
}
