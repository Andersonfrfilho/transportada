/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: "gerar de novo" — de um pedido `failed` ou `expired` do próprio usuário nasce um pedido novo, com o
 * mesmo filtro e o recorte de hoje. Auditado. Pedido que não está nesses estados volta como está.
 */
import { CONTRACTOR_PROOF_EXPORT_STATUS } from '../../shared/contractor-proof-export.constant.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { PortalProofExportNotFoundError } from '../domain/contractor-portal.error.js'
import type { ContractorProofExportRepositoryPort } from './contractor-proof-export.types.js'
import {
  toContractorProofExportView,
  type RequestContractorProofExport,
  type RequestContractorProofExportResult,
} from './request-contractor-proof-export.use-case.js'

export function createRetryContractorProofExportUseCase(dependencies: {
  readonly repository: Pick<ContractorProofExportRepositoryPort, 'auditRetry' | 'findForUser'>
  readonly requestExport: RequestContractorProofExport
}): (params: {
  readonly context: CompanyContext
  readonly correlationId: string
  readonly exportId: string
}) => Promise<RequestContractorProofExportResult> {
  const { repository, requestExport } = dependencies

  return async ({ context, correlationId, exportId }) => {
    const record = await repository.findForUser({
      companyId: context.companyId,
      id: exportId,
      userId: context.userId,
    })
    if (record === null) throw new PortalProofExportNotFoundError()
    const isRetryable =
      record.status === CONTRACTOR_PROOF_EXPORT_STATUS.failed ||
      record.status === CONTRACTOR_PROOF_EXPORT_STATUS.expired
    if (!isRetryable) return { created: false, view: toContractorProofExportView(record) }

    const result = await requestExport({
      ...(record.filter.batch === undefined
        ? {}
        : { batch: { index: record.filter.batch, size: record.filter.batchSize ?? 100 } }),
      context,
      correlationId,
      filter: {
        advanced: record.filter.advanced,
        numberFrom: record.filter.numberFrom,
        numberTo: record.filter.numberTo,
        search: record.filter.search,
        status: record.filter.status,
      },
      period: { from: new Date(record.filter.from), until: new Date(record.filter.until) },
    })
    await repository.auditRetry({
      actorUserId: context.userId,
      companyId: context.companyId,
      correlationId,
      exportId: record.id,
      newExportId: result.view.id,
    })
    return result
  }
}
