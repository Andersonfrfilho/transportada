/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Quantos comprovantes o filtro atual junta e em quantos PDFs (lotes) eles cabem. É a conta que o portal mostra antes
 * de pedir qualquer PDF; o pedido de cada lote refaz a mesma conta e a mesma ordem.
 */
import { assertAdvancedFilterWithinScope } from './assert-advanced-filter-scope.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  CONTRACTOR_PROOF_EXPORT_BATCH_DEFAULT_SIZE,
  CONTRACTOR_PROOF_EXPORT_MAX_PROOFS,
  CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES,
} from '../../shared/contractor-proof-export.constant.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type {
  ContractorDeliveryProofPort,
  ContractorProofNoteFilter,
} from './contractor-delivery-proof.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

export type PreviewContractorProofExportParams = {
  readonly batchSize?: number | undefined
  readonly context: CompanyContext
  readonly filter: Pick<
    ContractorProofNoteFilter,
    'advanced' | 'numberFrom' | 'numberTo' | 'search' | 'status'
  >
  readonly period: ContractorDeliveryPeriod
}

/** Quantas notas a prévia mostra por extenso: o resto vem só na contagem. */
export const CONTRACTOR_PROOF_EXPORT_PREVIEW_SAMPLE_SIZE = 10

/** Uma nota da amostra: o que o contratante reconhece (número e destinatário), nunca id interno nem chave de acesso. */
export type ContractorProofExportPreviewNote = {
  readonly number: string
  readonly proofCount: number
  readonly recipientName: string | null
  readonly series: string
}

export type ContractorProofExportPreview = {
  readonly batchCount: number
  readonly batchSize: number
  readonly maxBatchSize: number
  readonly noteCount: number
  readonly proofCount: number
  /** As primeiras notas do filtro, na ordem em que entram no primeiro lote. */
  readonly sample: readonly ContractorProofExportPreviewNote[]
  /** `true` quando o filtro passou do que o servidor ordena de uma vez: o total é "pelo menos" este. */
  readonly truncated: boolean
}

export type PreviewContractorProofExport = (
  params: PreviewContractorProofExportParams,
) => Promise<ContractorProofExportPreview>

export function createPreviewContractorProofExportUseCase(dependencies: {
  readonly clock: () => Date
  readonly portal: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
  readonly proofs: ContractorDeliveryProofPort
}): PreviewContractorProofExport {
  const { clock, portal, proofs } = dependencies

  return async (params) => {
    const { context, period } = params
    const batchSize = params.batchSize ?? CONTRACTOR_PROOF_EXPORT_BATCH_DEFAULT_SIZE
    const scope = await portal.resolveScope({ context })
    assertAdvancedFilterWithinScope(params.filter.advanced, scope.taxIds)
    const notes = await proofs.listPeriodNotes({
      companyId: context.companyId,
      filter: { ...params.filter, now: clock() },
      limit: CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES,
      period,
      scope,
    })
    const records = await proofs.listDocumentProofs({
      companyId: context.companyId,
      nfeDocumentIds: notes.map((note) => note.nfeDocumentId),
    })
    const proofsByNote = Map.groupBy(records, (record) => record.nfeDocumentId)
    return {
      batchCount: Math.ceil(records.length / batchSize),
      batchSize,
      maxBatchSize: CONTRACTOR_PROOF_EXPORT_MAX_PROOFS,
      noteCount: notes.length,
      proofCount: records.length,
      sample: notes.slice(0, CONTRACTOR_PROOF_EXPORT_PREVIEW_SAMPLE_SIZE).map((note) => ({
        number: note.number,
        proofCount: proofsByNote.get(note.nfeDocumentId)?.length ?? 0,
        recipientName: note.recipientName,
        series: note.series,
      })),
      truncated: notes.length >= CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES,
    }
  }
}
