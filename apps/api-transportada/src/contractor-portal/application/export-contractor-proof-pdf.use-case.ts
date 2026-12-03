/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Todos os comprovantes das notas do contratante no período, num PDF só, com o desenho do relatório
 * de canhotos do painel (spec 253), no mesmo filtro da lista. As fotos são lidas do bucket em paralelo
 * (com teto) antes de desenhar; passou do teto de comprovantes, o PDF para e diz isso na última
 * página. Uma montagem por pessoa de cada vez: o segundo clique recebe 429.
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
  CONTRACTOR_PROOF_PDF_READ_CONCURRENCY,
  CONTRACTOR_PROOF_PDF_TEXT,
} from '../domain/contractor-delivery-proof.constant.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import {
  ContractorDeliveryProofsEmptyError,
  ContractorProofPdfBusyError,
} from '../domain/contractor-portal.error.js'
import { buildContractorProofInfoLines } from '../domain/contractor-proof-pdf-lines.policy.js'
import type {
  ContractorDeliveryProofPort,
  ContractorPeriodProof,
  ContractorProofNoteFilter,
  ContractorProofObject,
} from './contractor-delivery-proof.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

const ISO_DATE_LENGTH = 10

export type ExportContractorProofPdfFilter = Omit<ContractorProofNoteFilter, 'now'>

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
  readonly filter?: ExportContractorProofPdfFilter | undefined
  readonly period: ContractorDeliveryPeriod
}) => Promise<ExportContractorProofPdfResult> {
  const { clock, proofs, renderer, report, repository, storage } = dependencies
  /** Por instância: basta para o clique repetido, que chega na mesma réplica pela mesma conexão. */
  const inFlight = new Set<string>()

  /** Uma nota a mais que o teto basta para saber se sobrou comprovante: toda nota listada tem um. */
  async function listPeriodProofs(input: {
    readonly context: CompanyContext
    readonly filter: ContractorProofNoteFilter
    readonly period: ContractorDeliveryPeriod
  }): Promise<readonly ContractorPeriodProof[]> {
    const { context, filter, period } = input
    const scope = await repository.resolveScope({ context })
    const notes = await proofs.listPeriodNotes({
      companyId: context.companyId,
      filter,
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

  async function readObject(object: ContractorProofObject): Promise<Uint8Array> {
    const stream = await storage.getObjectStream({ bucket: object.bucket, key: object.objectKey })
    return new Uint8Array(await new Response(stream).arrayBuffer())
  }

  /** Lê as fotos com no máximo N leituras ao mesmo tempo; o gateway recebe os bytes prontos. */
  async function prefetchImages(
    periodProofs: readonly ContractorPeriodProof[],
  ): Promise<ReadonlyMap<ContractorPeriodProof, Uint8Array>> {
    const bytes = new Map<ContractorPeriodProof, Uint8Array>()
    let next = 0
    async function worker(): Promise<void> {
      while (next < periodProofs.length) {
        const proof = periodProofs[next]
        next += 1
        if (proof !== undefined) bytes.set(proof, await readObject(proof.original))
      }
    }
    const workers = Array.from(
      { length: Math.min(CONTRACTOR_PROOF_PDF_READ_CONCURRENCY, periodProofs.length) },
      worker,
    )
    await Promise.all(workers)
    return bytes
  }

  function toImage(object: ContractorProofObject, bytes: Uint8Array | undefined): TripProofImage {
    return {
      mimeType: object.mimeType,
      read: async () => bytes ?? (await readObject(object)),
    }
  }

  function toBlocks(
    periodProofs: readonly ContractorPeriodProof[],
    images: ReadonlyMap<ContractorPeriodProof, Uint8Array>,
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
        image: toImage(proof.original, images.get(proof)),
        infoLines: buildContractorProofInfoLines({
          index,
          proof,
          total: totals.get(proof.nfeDocumentId) ?? 1,
        }),
      }
    })
  }

  async function exportPdf(input: {
    readonly context: CompanyContext
    readonly filter: ExportContractorProofPdfFilter
    readonly period: ContractorDeliveryPeriod
  }): Promise<ExportContractorProofPdfResult> {
    const { context } = input
    const generatedAt = clock()
    const periodProofs = await listPeriodProofs({
      context,
      filter: { ...input.filter, now: generatedAt },
      period: input.period,
    })
    if (periodProofs.length === 0) throw new ContractorDeliveryProofsEmptyError()

    const isTruncated = periodProofs.length > CONTRACTOR_PROOF_PDF_MAX_PROOFS
    const kept = periodProofs.slice(0, CONTRACTOR_PROOF_PDF_MAX_PROOFS)
    const [images, letterhead, exporterName] = await Promise.all([
      prefetchImages(kept),
      report.findLetterhead({ companyId: context.companyId }),
      report.findExporterName({ userId: context.userId }).catch(() => undefined),
    ])
    const stream = await renderer.render({
      blocks: toBlocks(kept, images),
      closingNote: isTruncated ? CONTRACTOR_PROOF_PDF_TEXT.truncated : undefined,
      exportedBy: exporterName ?? TRIP_PROOF_REPORT_TEXT.unknownExporter,
      generatedAt,
      letterhead,
    })
    const datePart = generatedAt.toISOString().slice(0, ISO_DATE_LENGTH).replaceAll('-', '')
    return { filename: `${CONTRACTOR_PROOF_PDF_FILENAME_PREFIX}-${datePart}.pdf`, stream }
  }

  return async ({ context, filter, period }) => {
    const key = `${context.companyId}:${context.userId}`
    if (inFlight.has(key)) throw new ContractorProofPdfBusyError()
    inFlight.add(key)
    try {
      return await exportPdf({ context, filter: filter ?? {}, period })
    } finally {
      inFlight.delete(key)
    }
  }
}
