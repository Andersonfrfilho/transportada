/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { AdvancedFilterModel } from '../domain/contractor-proof-advanced-filter.policy.js'
import type { TripDeliveryProofKind } from '../../database/trip.schema.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import type { ContractorDeliveryStatusFilter } from '../infrastructure/contractor-delivery-stage.support.js'

/** O mesmo filtro da lista de notas: situação e busca por número, destinatário ou cidade. */
export type ContractorProofNoteFilter = {
  readonly now: Date
  /** Faixa do número da nota (inclusive nos dois lados); notas de número não numérico ficam de fora dela. */
  /** Grupos de condições E/OU do modal de exportação (já validados pela rota). */
  readonly advanced?: AdvancedFilterModel | undefined
  readonly numberFrom?: number | undefined
  readonly numberTo?: number | undefined
  readonly search?: string | undefined
  readonly status?: ContractorDeliveryStatusFilter | undefined
}

/** `bucket` e `objectKey` nunca saem do servidor. */
export type ContractorProofObject = {
  readonly bucket: string
  readonly mimeType: string
  readonly objectKey: string
}

export type ContractorProofRecord = {
  readonly createdAt: Date
  readonly kind: TripDeliveryProofKind
  readonly nfeDocumentId: string
  readonly original: ContractorProofObject
  readonly thumbnail: ContractorProofObject | null
}

export type ContractorProofNote = {
  readonly accessKey: string
  readonly deliveredAt: Date | null
  readonly nfeDocumentId: string
  readonly number: string
  readonly recipientName: string | null
  readonly returnedAt: Date | null
  readonly series: string
}

export type ContractorPeriodProof = ContractorProofRecord & { readonly note: ContractorProofNote }

/** O que a tela recebe: posição (1, 2, …) na ordem de chegada, nunca id interno. */
export type ContractorProofSummary = {
  readonly createdAt: string
  readonly hasThumbnail: boolean
  readonly kind: TripDeliveryProofKind
  readonly position: number
}

export type ContractorProofImageSize = 'full' | 'thumbnail'

export type ContractorProofImage = {
  readonly mimeType: string
  readonly stream: ReadableStream<Uint8Array>
}

export type ContractorDeliveryProofPort = {
  /** `null` quando a chave não é de nota do recorte ou não existe — as duas respondem igual. */
  findDocumentId(input: {
    readonly accessKey: string
    readonly companyId: string
    readonly scope: ContractorScope
  }): Promise<string | null>
  /** Em `created_at` crescente por nota; canhoto recusado na conferência não sai. */
  listDocumentProofs(input: {
    readonly companyId: string
    readonly nfeDocumentIds: readonly string[]
  }): Promise<readonly ContractorProofRecord[]>
  /** Notas do período e do recorte que têm comprovante, da emissão mais recente para a mais antiga. */
  listPeriodNotes(input: {
    readonly companyId: string
    readonly filter: ContractorProofNoteFilter
    readonly limit: number
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<readonly ContractorProofNote[]>
}
