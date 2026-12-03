/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: o link assinado de download. Só do próprio pedido, só `ready` e dentro da validade, e só se o recorte
 * de hoje ainda for o do pedido (vínculo que mudou deixa o arquivo antigo inacessível). Qualquer outra coisa é 404.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS,
  CONTRACTOR_PROOF_EXPORT_STATUS,
} from '../../shared/contractor-proof-export.constant.js'
import { buildContractorProofExportScopeSignature } from '../domain/contractor-proof-export-key.policy.js'
import { PortalProofExportNotFoundError } from '../domain/contractor-portal.error.js'
import type { ContractorProofExportRepositoryPort } from './contractor-proof-export.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

const ISO_DATE_LENGTH = 10
const FILENAME_PREFIX = 'comprovantes'

export type ContractorProofExportLink = {
  readonly expiresAt: string
  readonly url: string
}

export function createReadContractorProofExportLinkUseCase(dependencies: {
  readonly bucket: string
  readonly clock: () => Date
  readonly portal: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
  readonly repository: Pick<ContractorProofExportRepositoryPort, 'findForUser'>
  readonly storage: {
    readonly createSignedDownload: (input: {
      readonly bucket: string
      readonly disposition: 'attachment'
      readonly expiresInSeconds: number
      readonly filename: string
      readonly key: string
    }) => Promise<URL>
  }
}): (params: {
  readonly context: CompanyContext
  readonly exportId: string
}) => Promise<ContractorProofExportLink> {
  const { bucket, clock, portal, repository, storage } = dependencies

  return async ({ context, exportId }) => {
    const record = await repository.findForUser({
      companyId: context.companyId,
      id: exportId,
      userId: context.userId,
    })
    const now = clock()
    if (
      record === null ||
      record.status !== CONTRACTOR_PROOF_EXPORT_STATUS.ready ||
      record.objectKey === null ||
      record.expiresAt === null ||
      record.expiresAt.getTime() <= now.getTime()
    ) {
      throw new PortalProofExportNotFoundError()
    }
    const scope = await portal.resolveScope({ context })
    if (buildContractorProofExportScopeSignature(scope.taxIds) !== record.scopeSignature) {
      throw new PortalProofExportNotFoundError()
    }
    const datePart = (record.readyAt ?? now)
      .toISOString()
      .slice(0, ISO_DATE_LENGTH)
      .replaceAll('-', '')
    const url = await storage.createSignedDownload({
      bucket,
      disposition: 'attachment',
      expiresInSeconds: CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS,
      filename: `${FILENAME_PREFIX}-${datePart}.pdf`,
      key: record.objectKey,
    })
    return {
      expiresAt: new Date(
        now.getTime() + CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS * 1000,
      ).toISOString(),
      url: url.toString(),
    }
  }
}
