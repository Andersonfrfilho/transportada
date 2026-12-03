/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: a equipe vê os pedidos de PDF da empresa e reprocessa em massa. O reprocesso respeita a idempotência
 * (só `failed`/`expired` geram pedido novo) e devolve o resumo por item.
 */
import { randomUUID } from 'node:crypto'

import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorProofExportStatus } from '../../shared/contractor-proof-export.constant.js'
import type {
  ContractorProofExportRepositoryPort,
  ContractorProofExportRetryItem,
} from './contractor-proof-export.types.js'

export type ContractorProofExportAdminRow = {
  readonly contractorNames: string | null
  readonly createdAt: string
  readonly expiresAt: string | null
  readonly failureCode: string | null
  readonly id: string
  readonly proofCount: number
  readonly readyAt: string | null
  readonly requesterName: string | null
  readonly status: ContractorProofExportStatus
}

export function createListContractorProofExportsForCompanyUseCase(dependencies: {
  readonly repository: Pick<ContractorProofExportRepositoryPort, 'listForCompany'>
}): (params: {
  readonly context: CompanyContext
  readonly from: Date | undefined
  readonly page: number
  readonly perPage: number
  readonly search: string | undefined
  readonly status: ContractorProofExportStatus | undefined
  readonly until: Date | undefined
}) => Promise<{ readonly rows: readonly ContractorProofExportAdminRow[]; readonly total: number }> {
  return async ({ context, ...query }) => {
    const { rows, total } = await dependencies.repository.listForCompany({
      companyId: context.companyId,
      ...query,
    })
    return {
      rows: rows.map((record) => ({
        contractorNames: record.contractorNames,
        createdAt: record.createdAt.toISOString(),
        expiresAt: record.expiresAt?.toISOString() ?? null,
        failureCode: record.failureCode,
        id: record.id,
        proofCount: record.proofCount,
        readyAt: record.readyAt?.toISOString() ?? null,
        requesterName: record.requesterName,
        status: record.status,
      })),
      total,
    }
  }
}

export function createRetryContractorProofExportsUseCase(dependencies: {
  readonly clock: () => Date
  readonly newId?: () => string
  readonly repository: Pick<ContractorProofExportRepositoryPort, 'retryMany'>
}): (params: {
  readonly context: CompanyContext
  readonly correlationId: string
  readonly ids: readonly string[]
}) => Promise<readonly ContractorProofExportRetryItem[]> {
  const newId = dependencies.newId ?? randomUUID

  return ({ context, correlationId, ids }) =>
    dependencies.repository.retryMany({
      actorUserId: context.userId,
      companyId: context.companyId,
      correlationId,
      ids,
      newIds: ids.map(() => newId()),
      now: dependencies.clock(),
    })
}
