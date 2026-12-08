/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: quando um pedido pode ser baixado. Só do próprio usuário, só `ready`, dentro da validade e só se o
 * recorte de hoje ainda for o do pedido. Uma regra para o link de um PDF e para o ZIP de vários: qualquer outra coisa
 * é 404, sem dizer qual das condições falhou.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { CONTRACTOR_PROOF_EXPORT_STATUS } from '../../shared/contractor-proof-export.constant.js'
import { buildContractorProofExportScopeSignature } from '../domain/contractor-proof-export-key.policy.js'
import { PortalProofExportNotFoundError } from '../domain/contractor-portal.error.js'
import type {
  ContractorProofExportRecord,
  ContractorProofExportRepositoryPort,
} from './contractor-proof-export.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

export type DownloadableProofExport = ContractorProofExportRecord & {
  readonly objectKey: string
}

export async function readDownloadableProofExport(input: {
  readonly context: CompanyContext
  readonly exportId: string
  readonly now: Date
  readonly portal: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
  readonly repository: Pick<ContractorProofExportRepositoryPort, 'findForUser'>
}): Promise<DownloadableProofExport> {
  const { context, now, portal, repository } = input
  const record = await repository.findForUser({
    companyId: context.companyId,
    id: input.exportId,
    userId: context.userId,
  })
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
  return { ...record, objectKey: record.objectKey }
}
