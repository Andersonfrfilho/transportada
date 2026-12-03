/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: os pedidos recentes do próprio usuário ("Meus PDFs"). Nunca os de outro usuário da empresa.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { CONTRACTOR_PROOF_EXPORT_LIST_LIMIT } from '../../shared/contractor-proof-export.constant.js'
import type {
  ContractorProofExportRepositoryPort,
  ContractorProofExportView,
} from './contractor-proof-export.types.js'
import { toContractorProofExportView } from './request-contractor-proof-export.use-case.js'

export function createListContractorProofExportsUseCase(dependencies: {
  readonly repository: Pick<ContractorProofExportRepositoryPort, 'listForUser'>
}): (params: {
  readonly context: CompanyContext
}) => Promise<readonly ContractorProofExportView[]> {
  return async ({ context }) => {
    const records = await dependencies.repository.listForUser({
      companyId: context.companyId,
      limit: CONTRACTOR_PROOF_EXPORT_LIST_LIMIT,
      userId: context.userId,
    })
    return records.map(toContractorProofExportView)
  }
}
