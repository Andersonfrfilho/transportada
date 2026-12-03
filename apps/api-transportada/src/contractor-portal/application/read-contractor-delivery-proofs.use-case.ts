/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ArchiveObjectStreamGateway } from '../../shared/archive-stream.service.js'
import { ContractorDeliveryNotFoundError } from '../domain/contractor-portal.error.js'
import type {
  ContractorDeliveryProofPort,
  ContractorProofImage,
  ContractorProofImageSize,
  ContractorProofRecord,
  ContractorProofSummary,
} from './contractor-delivery-proof.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'
import { CONTRACTOR_PROOF_IMAGE_MIME_TYPES } from '../domain/contractor-delivery-proof.constant.js'

type ProofDependencies = {
  readonly proofs: ContractorDeliveryProofPort
  readonly repository: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
}

/** Chave que não é dele responde como chave que não existe (ADR-0050 §4). */
export function createReadContractorDeliveryProofsUseCase(
  dependencies: ProofDependencies,
): (input: {
  readonly accessKey: string
  readonly context: CompanyContext
}) => Promise<readonly ContractorProofSummary[]> {
  return async ({ accessKey, context }) => {
    const proofs = await listNoteProofs({ accessKey, context, dependencies })
    return proofs.map((proof, index) => ({
      createdAt: proof.createdAt.toISOString(),
      hasThumbnail: proof.thumbnail !== null,
      kind: proof.kind,
      position: index + 1,
    }))
  }
}

/**
 * A imagem é nomeada pela chave da nota e pela posição na lista — nunca por id interno. Posição que
 * não existe, nota fora do recorte e objeto que não é imagem respondem o mesmo 404.
 */
export function createReadContractorDeliveryProofImageUseCase(
  dependencies: ProofDependencies & { readonly storage: ArchiveObjectStreamGateway },
): (input: {
  readonly accessKey: string
  readonly context: CompanyContext
  readonly position: number
  readonly size: ContractorProofImageSize
}) => Promise<ContractorProofImage> {
  return async ({ accessKey, context, position, size }) => {
    const proofs = await listNoteProofs({ accessKey, context, dependencies })
    const proof = proofs[position - 1]
    if (proof === undefined) throw new ContractorDeliveryNotFoundError()

    const object = size === 'thumbnail' ? (proof.thumbnail ?? proof.original) : proof.original
    if (!CONTRACTOR_PROOF_IMAGE_MIME_TYPES.has(object.mimeType)) {
      throw new ContractorDeliveryNotFoundError()
    }
    const stream = await dependencies.storage.getObjectStream({
      bucket: object.bucket,
      key: object.objectKey,
    })
    return { mimeType: object.mimeType, stream }
  }
}

async function listNoteProofs(input: {
  readonly accessKey: string
  readonly context: CompanyContext
  readonly dependencies: ProofDependencies
}): Promise<readonly ContractorProofRecord[]> {
  const { accessKey, context, dependencies } = input
  const { proofs, repository } = dependencies
  const scope = await repository.resolveScope({ context })
  const documentId = await proofs.findDocumentId({
    accessKey,
    companyId: context.companyId,
    scope,
  })
  if (documentId === null) throw new ContractorDeliveryNotFoundError()

  return proofs.listDocumentProofs({ companyId: context.companyId, nfeDocumentIds: [documentId] })
}
