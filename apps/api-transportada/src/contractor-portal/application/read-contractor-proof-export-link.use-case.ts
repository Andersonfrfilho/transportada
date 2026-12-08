/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: o link assinado de download. Só do próprio pedido, só `ready` e dentro da validade, e só se o recorte
 * de hoje ainda for o do pedido (vínculo que mudou deixa o arquivo antigo inacessível). Qualquer outra coisa é 404.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS } from '../../shared/contractor-proof-export.constant.js'
import { readDownloadableProofExport } from './contractor-proof-export-downloadable.policy.js'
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
    const now = clock()
    const record = await readDownloadableProofExport({
      context,
      exportId,
      now,
      portal,
      repository,
    })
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
