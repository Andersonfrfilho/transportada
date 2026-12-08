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
  /** Chave de acesso de 44 dígitos; vem do banco, nunca do cliente. */
  readonly accessKey?: string | null | undefined
  readonly deliveredAt: Date | null
  readonly emitterName?: string | null | undefined
  readonly issuedAt?: Date | null | undefined
  /** Endereço do destinatário já montado (rua, número, bairro, CEP); cidade/UF vão em campo próprio. */
  readonly recipientAddress?: string | null | undefined
  readonly recipientCity?: string | null | undefined
  readonly recipientState?: string | null | undefined
  /** Valor da nota como o banco devolve (`numeric` em texto), formatado só na hora de desenhar. */
  readonly totalValue?: string | null | undefined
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
  /** Telefones (e e-mail) de atendimento cadastrados da transportada, já formatados; vazio quando não há. */
  readonly contactLine?: string | undefined
  readonly legalName: string
  readonly logoBytes: Uint8Array | undefined
  readonly taxLine: string
}

/** O cartão de informações de cada comprovante: título, selo do tipo e campos rotulados. Nunca motorista, placa nem frete. */
export type ProofInfoCard = {
  readonly accessKey: string | undefined
  readonly badge: string
  readonly rows: readonly (readonly ProofInfoCell[])[]
  readonly title: string
}

export type ProofInfoCell = {
  readonly label: string
  /** Quantas das três colunas da linha a célula ocupa. */
  readonly span: 1 | 2 | 3
  readonly value: string
}

export type ProofPdfBlock = {
  readonly card?: ProofInfoCard | undefined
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
