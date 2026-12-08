/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (ADR-0119, `code-standart.md` §18): gera o PDF de um pedido do portal. Idempotente pelo
 * claim — mensagem repetida, pedido pronto ou de outro worker é `skipped`. Erro temporário devolve o
 * pedido a `pending` com espera exponencial persistida (e um evento novo na outbox); o que esgota as
 * tentativas, ou nunca vai dar certo, termina `failed` com código legível. O arquivo vai a um
 * temporário primeiro porque o `create-only` do bucket exige tamanho e sha-256 antes do envio.
 */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  CONTRACTOR_PROOF_EXPORT_CLAIM_LEASE_MS,
  CONTRACTOR_PROOF_EXPORT_FAILURE,
  CONTRACTOR_PROOF_EXPORT_MAX_PROOFS,
  CONTRACTOR_PROOF_EXPORT_RETRY_BASE_DELAY_MS,
} from '../../shared/contractor-proof-export.constant.js'
import { buildProofExportObjectKey } from '../domain/contractor-proof-export-object-key.policy.js'
import { buildProofInfoLines } from '../domain/contractor-proof-export-lines.policy.js'
import { buildProofInfoCard } from '../domain/contractor-proof-info-card.policy.js'
import {
  PROOF_PDF_TEXT,
  PROOF_REPORT_TEXT,
} from '../domain/contractor-proof-export-text.constant.js'
import type {
  PeriodProof,
  ProofObject,
  ProofPdfBlock,
} from '../domain/contractor-proof-export.types.js'
import type { ContractorProofPdfRenderer } from '../infrastructure/contractor-proof-pdf.renderer.js'
import type {
  ClaimedProofExport,
  ContractorProofExportRepositoryPort,
} from './contractor-proof-export.port.js'

const OBJECT_TOO_LARGE_CODE = 'OBJECT_STORAGE_OBJECT_TOO_LARGE'
const PDF_MIME_TYPE = 'application/pdf'

export type ContractorProofExportOutcome = 'failed' | 'generated' | 'retry_scheduled' | 'skipped'

type StoragePort = {
  deleteObject(input: { readonly bucket: string; readonly key: string }): Promise<void>
  getObjectStream(input: {
    readonly bucket: string
    readonly key: string
  }): Promise<ReadableStream<Uint8Array>>
  storeObject(input: {
    readonly body: ReadableStream<Uint8Array>
    readonly bucket: string
    readonly contentLength: number
    readonly contentType: string
    readonly key: string
    readonly sha256: string
  }): Promise<unknown>
}

export type GenerateContractorProofExportDependencies = {
  readonly bucket: string
  readonly claimOwner: string
  readonly maxProofs?: number
  readonly now: () => Date
  readonly renderer: ContractorProofPdfRenderer
  readonly repository: ContractorProofExportRepositoryPort
  readonly storage: StoragePort
  readonly temporaryDirectory?: string
}

export type GenerateContractorProofExportParams = {
  readonly companyId: string
  readonly correlationId: string
  readonly exportId: string
}

export class ContractorProofExportPermanentError extends Error {
  public constructor(public readonly failureCode: string) {
    super(failureCode)
    this.name = 'ContractorProofExportPermanentError'
  }
}

function isObjectTooLarge(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === OBJECT_TOO_LARGE_CODE
  )
}

export function resolveRetryDelayMs(attempt: number): number {
  return CONTRACTOR_PROOF_EXPORT_RETRY_BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1)
}

async function hashFile(path: string): Promise<string> {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(path)) digest.update(chunk as Buffer)
  return digest.digest('hex')
}

function toBlocks(proofs: readonly PeriodProof[]): readonly ProofPdfBlock[] {
  const totals = new Map<string, number>()
  for (const proof of proofs) {
    totals.set(proof.nfeDocumentId, (totals.get(proof.nfeDocumentId) ?? 0) + 1)
  }
  const indexes = new Map<string, number>()
  return proofs.map((proof) => {
    const index = (indexes.get(proof.nfeDocumentId) ?? 0) + 1
    indexes.set(proof.nfeDocumentId, index)
    const total = totals.get(proof.nfeDocumentId) ?? 1
    return {
      card: buildProofInfoCard({ index, proof, total }),
      image: proof.original,
      infoLines: buildProofInfoLines({
        index,
        proof,
        total: totals.get(proof.nfeDocumentId) ?? 1,
      }),
    }
  })
}

export function createGenerateContractorProofExportUseCase(
  dependencies: GenerateContractorProofExportDependencies,
): (params: GenerateContractorProofExportParams) => Promise<ContractorProofExportOutcome> {
  const { bucket, claimOwner, now, renderer, repository, storage } = dependencies
  const maxProofs = dependencies.maxProofs ?? CONTRACTOR_PROOF_EXPORT_MAX_PROOFS
  const directory = dependencies.temporaryDirectory ?? tmpdir()

  async function readImage(object: ProofObject): Promise<Uint8Array | undefined> {
    try {
      const stream = await storage.getObjectStream({ bucket: object.bucket, key: object.objectKey })
      return new Uint8Array(await new Response(stream).arrayBuffer())
    } catch {
      return undefined
    }
  }

  async function buildPdf(claim: ClaimedProofExport, outputPath: string): Promise<void> {
    const generatedAt = now()
    const proofs = await repository.listProofs({ claim, limit: maxProofs + 1, now: generatedAt })
    if (proofs.length === 0) {
      throw new ContractorProofExportPermanentError(CONTRACTOR_PROOF_EXPORT_FAILURE.noProofs)
    }
    const isTruncated = proofs.length > maxProofs
    const [letterhead, exporterName] = await Promise.all([
      repository.findLetterhead({ companyId: claim.companyId }),
      repository.findExporterName({ userId: claim.requestedByUserId }).catch(() => undefined),
    ])
    await renderer.render({
      blocks: toBlocks(proofs.slice(0, maxProofs)),
      closingNote: isTruncated ? PROOF_PDF_TEXT.truncated : undefined,
      exportedBy: exporterName ?? PROOF_REPORT_TEXT.unknownExporter,
      generatedAt,
      letterhead,
      outputPath,
      readImage,
    })
  }

  async function upload(claim: ClaimedProofExport, outputPath: string): Promise<string> {
    const { size } = await stat(outputPath)
    const sha256 = await hashFile(outputPath)
    const key = buildProofExportObjectKey({
      attempt: claim.attempt,
      companyId: claim.companyId,
      exportId: claim.id,
    })
    try {
      await storage.storeObject({
        body: Bun.file(outputPath).stream(),
        bucket,
        contentLength: size,
        contentType: PDF_MIME_TYPE,
        key,
        sha256,
      })
    } catch (error) {
      if (isObjectTooLarge(error)) {
        throw new ContractorProofExportPermanentError(CONTRACTOR_PROOF_EXPORT_FAILURE.tooLarge)
      }
      throw error
    }
    return key
  }

  /** O arquivo subiu mas o pedido não ficou `ready`: sem a linha apontando para ele, só a limpeza o alcança. */
  async function discardUploadedObject(key: string): Promise<void> {
    try {
      await storage.deleteObject({ bucket, key })
    } catch {
      // A varredura repete a limpeza dos pedidos `failed` e `expired`.
    }
  }

  async function settleFailure(
    claim: ClaimedProofExport,
    params: GenerateContractorProofExportParams,
    error: unknown,
    uploadedKey: string | undefined,
  ): Promise<ContractorProofExportOutcome> {
    if (uploadedKey !== undefined) await discardUploadedObject(uploadedKey)
    const ids = { claimOwner, companyId: claim.companyId, exportId: claim.id }
    if (error instanceof ContractorProofExportPermanentError) {
      await repository.markFailed({ ...ids, failureCode: error.failureCode, now: now() })
      return 'failed'
    }
    if (claim.attempt >= claim.maxAttempts) {
      await repository.markFailed({
        ...ids,
        failureCode: CONTRACTOR_PROOF_EXPORT_FAILURE.exhausted,
        now: now(),
      })
      return 'failed'
    }
    const current = now()
    await repository.scheduleRetry({
      ...ids,
      correlationId: params.correlationId,
      nextAttemptAt: new Date(current.getTime() + resolveRetryDelayMs(claim.attempt)),
      now: current,
    })
    return 'retry_scheduled'
  }

  return async (params) => {
    const claim = await repository.claim({
      claimOwner,
      companyId: params.companyId,
      exportId: params.exportId,
      leaseMs: CONTRACTOR_PROOF_EXPORT_CLAIM_LEASE_MS,
      now: now(),
    })
    if (claim === undefined) return 'skipped'

    const outputPath = join(directory, `${claim.id}-${claim.attempt}.pdf`)
    let uploadedKey: string | undefined
    try {
      await buildPdf(claim, outputPath)
      const objectKey = await upload(claim, outputPath)
      uploadedKey = objectKey
      const { size } = await stat(outputPath)
      await repository.markReady({
        claimOwner,
        companyId: claim.companyId,
        exportId: claim.id,
        now: now(),
        objectKey,
        sizeBytes: size,
      })
      return 'generated'
    } catch (error) {
      return await settleFailure(claim, params, error, uploadedKey)
    } finally {
      await rm(outputPath, { force: true })
    }
  }
}
