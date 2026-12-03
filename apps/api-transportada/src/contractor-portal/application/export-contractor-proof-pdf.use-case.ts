/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Todos os comprovantes das notas do contratante no período, num PDF só, com o desenho do relatório
 * de canhotos do painel (spec 253). As imagens são lidas uma de cada vez, só quando o gateway as
 * desenha; passou do teto, o PDF para e diz isso na última página.
 */
import type { ArchiveObjectStreamGateway } from '../../shared/archive-stream.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type {
  TripProofPdfRenderer,
  TripProofReportPort,
} from '../../trips/application/trip-proof-report.port.js'
import { TRIP_PROOF_REPORT_TEXT } from '../../trips/domain/trip-proof-report.constant.js'
import type {
  DescribedProofBlock,
  TripProofImage,
} from '../../trips/domain/trip-proof-report.types.js'
import {
  CONTRACTOR_PROOF_PDF_FILENAME_PREFIX,
  CONTRACTOR_PROOF_PDF_MAX_PROOFS,
  CONTRACTOR_PROOF_PDF_TEXT,
} from '../domain/contractor-delivery-proof.constant.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import { ContractorDeliveryProofsEmptyError } from '../domain/contractor-portal.error.js'
import { buildContractorProofInfoLines } from '../domain/contractor-proof-pdf-lines.policy.js'
import type {
  ContractorDeliveryProofPort,
  ContractorPeriodProof,
  ContractorProofObject,
} from './contractor-delivery-proof.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

const ISO_DATE_LENGTH = 10

export type ExportContractorProofPdfResult = {
  readonly filename: string
  readonly stream: ReadableStream<Uint8Array>
}

export function createExportContractorProofPdfUseCase(dependencies: {
  readonly clock: () => Date
  readonly proofs: ContractorDeliveryProofPort
  readonly renderer: TripProofPdfRenderer
  readonly report: Pick<TripProofReportPort, 'findExporterName' | 'findLetterhead'>
  readonly repository: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
  readonly storage: ArchiveObjectStreamGateway
}): (input: {
  readonly context: CompanyContext
  readonly period: ContractorDeliveryPeriod
}) => Promise<ExportContractorProofPdfResult> {
  const { clock, proofs, renderer, report, repository, storage } = dependencies

  /** Uma nota a mais que o teto basta para saber se sobrou comprovante: toda nota listada tem um. */
  async function listPeriodProofs(input: {
    readonly context: CompanyContext
    readonly period: ContractorDeliveryPeriod
  }): Promise<readonly ContractorPeriodProof[]> {
    const { context, period } = input
    const scope = await repository.resolveScope({ context })
    const notes = await proofs.listPeriodNotes({
      companyId: context.companyId,
      limit: CONTRACTOR_PROOF_PDF_MAX_PROOFS + 1,
      period,
      scope,
    })
    const records = await proofs.listDocumentProofs({
      companyId: context.companyId,
      nfeDocumentIds: notes.map((note) => note.nfeDocumentId),
    })
    const recordsByNote = Map.groupBy(records, (record) => record.nfeDocumentId)
    return notes.flatMap((note) =>
      (recordsByNote.get(note.nfeDocumentId) ?? []).map((record) => ({ ...record, note })),
    )
  }

  function toImage(object: ContractorProofObject): TripProofImage {
    return {
      mimeType: object.mimeType,
      read: async () => {
        const stream = await storage.getObjectStream({
          bucket: object.bucket,
          key: object.objectKey,
        })
        return new Uint8Array(await new Response(stream).arrayBuffer())
      },
    }
  }

  function toBlocks(
    periodProofs: readonly ContractorPeriodProof[],
  ): readonly DescribedProofBlock[] {
    const totals = new Map<string, number>()
    for (const proof of periodProofs) {
      totals.set(proof.nfeDocumentId, (totals.get(proof.nfeDocumentId) ?? 0) + 1)
    }
    const indexes = new Map<string, number>()
    return periodProofs.map((proof) => {
      const index = (indexes.get(proof.nfeDocumentId) ?? 0) + 1
      indexes.set(proof.nfeDocumentId, index)
      return {
        image: toImage(proof.original),
        infoLines: buildContractorProofInfoLines({
          index,
          proof,
          total: totals.get(proof.nfeDocumentId) ?? 1,
        }),
      }
    })
  }

  return async ({ context, period }) => {
    const periodProofs = await listPeriodProofs({ context, period })
    if (periodProofs.length === 0) throw new ContractorDeliveryProofsEmptyError()

    const isTruncated = periodProofs.length > CONTRACTOR_PROOF_PDF_MAX_PROOFS
    const blocks = toBlocks(periodProofs).slice(0, CONTRACTOR_PROOF_PDF_MAX_PROOFS)
    const [letterhead, exporterName] = await Promise.all([
      report.findLetterhead({ companyId: context.companyId }),
      report.findExporterName({ userId: context.userId }).catch(() => undefined),
    ])
    const generatedAt = clock()
    const stream = await renderer.render({
      blocks,
      closingNote: isTruncated ? CONTRACTOR_PROOF_PDF_TEXT.truncated : undefined,
      exportedBy: exporterName ?? TRIP_PROOF_REPORT_TEXT.unknownExporter,
      generatedAt,
      letterhead,
    })
    const datePart = generatedAt.toISOString().slice(0, ISO_DATE_LENGTH).replaceAll('-', '')
    return { filename: `${CONTRACTOR_PROOF_PDF_FILENAME_PREFIX}-${datePart}.pdf`, stream }
  }
}
