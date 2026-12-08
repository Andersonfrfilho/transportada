/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (ADR-0119): pede o PDF de comprovantes do período. Confere o tamanho, grava pedido e outbox na
 * mesma transação e responde na hora; quem gera o arquivo é o worker. O mesmo pedido (mesmo usuário, recorte e
 * filtro) devolve o que já existe.
 */
import { randomUUID } from 'node:crypto'

import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  CONTRACTOR_PROOF_EXPORT_MAX_PROOFS,
  CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES,
  CONTRACTOR_PROOF_EXPORT_STATUS,
  type ContractorProofExportStatus,
} from '../../shared/contractor-proof-export.constant.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import {
  buildContractorProofExportIdempotencyKey,
  buildContractorProofExportScopeSignature,
} from '../domain/contractor-proof-export-key.policy.js'
import {
  ContractorDeliveryProofsEmptyError,
  ContractorProofExportTooLargeError,
} from '../domain/contractor-portal.error.js'
import type {
  ContractorDeliveryProofPort,
  ContractorProofNoteFilter,
} from './contractor-delivery-proof.types.js'
import { assertAdvancedFilterWithinScope } from './assert-advanced-filter-scope.js'
import type {
  ContractorProofExportRecord,
  ContractorProofExportRepositoryPort,
  ContractorProofExportView,
} from './contractor-proof-export.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

export type RequestContractorProofExportParams = {
  /** Lote (1, 2, …) de `batchSize` comprovantes; sem ele o pedido é o do filtro inteiro, com o teto de sempre. */
  readonly batch?: { readonly index: number; readonly size: number } | undefined
  readonly context: CompanyContext
  readonly correlationId: string
  readonly filter: Pick<
    ContractorProofNoteFilter,
    'advanced' | 'numberFrom' | 'numberTo' | 'search' | 'status'
  >
  readonly period: ContractorDeliveryPeriod
}

export type RequestContractorProofExportResult = {
  readonly created: boolean
  readonly view: ContractorProofExportView
}

export type RequestContractorProofExport = (
  params: RequestContractorProofExportParams,
) => Promise<RequestContractorProofExportResult>

export function toContractorProofExportView(
  record: ContractorProofExportRecord,
): ContractorProofExportView {
  return {
    createdAt: record.createdAt.toISOString(),
    expiresAt: record.expiresAt?.toISOString() ?? null,
    failureCode:
      record.status === CONTRACTOR_PROOF_EXPORT_STATUS.failed ? record.failureCode : null,
    filter: {
      batch: record.filter.batch ?? null,
      batchSize: record.filter.batchSize ?? null,
      from: record.filter.from,
      until: record.filter.until,
    },
    id: record.id,
    proofCount: record.proofCount,
    readyAt: record.readyAt?.toISOString() ?? null,
    status: record.status as ContractorProofExportStatus,
  }
}

export function createRequestContractorProofExportUseCase(dependencies: {
  readonly clock: () => Date
  readonly newId?: () => string
  readonly proofs: ContractorDeliveryProofPort
  readonly repository: ContractorProofExportRepositoryPort
  readonly portal: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
}): RequestContractorProofExport {
  const { clock, proofs, repository, portal } = dependencies
  const newId = dependencies.newId ?? randomUUID

  /**
   * Sem lote, uma nota a mais que o teto basta (toda nota listada tem comprovante). Com lote, planeja sobre a lista
   * inteira (até o teto de notas varridas) e fica com a fatia do lote — a mesma ordem que o worker usa.
   */
  async function countProofs(params: RequestContractorProofExportParams): Promise<number> {
    const { batch, context, period } = params
    const scope = await portal.resolveScope({ context })
    assertAdvancedFilterWithinScope(params.filter.advanced, scope.taxIds)
    const notes = await proofs.listPeriodNotes({
      companyId: context.companyId,
      filter: { ...params.filter, now: clock() },
      limit:
        batch === undefined
          ? CONTRACTOR_PROOF_EXPORT_MAX_PROOFS + 1
          : CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES,
      period,
      scope,
    })
    const records = await proofs.listDocumentProofs({
      companyId: context.companyId,
      nfeDocumentIds: notes.map((note) => note.nfeDocumentId),
    })
    if (batch === undefined) return records.length
    const start = (batch.index - 1) * batch.size
    return Math.max(0, Math.min(batch.size, records.length - start))
  }

  return async (params) => {
    const { context, period } = params
    const proofCount = await countProofs(params)
    if (proofCount === 0) throw new ContractorDeliveryProofsEmptyError()
    if (proofCount > CONTRACTOR_PROOF_EXPORT_MAX_PROOFS)
      throw new ContractorProofExportTooLargeError()

    const scope = await portal.resolveScope({ context })
    const scopeSignature = buildContractorProofExportScopeSignature(scope.taxIds)
    const filter = {
      ...(params.batch === undefined
        ? {}
        : { batch: params.batch.index, batchSize: params.batch.size }),
      from: period.from.toISOString(),
      ...(params.filter.advanced === undefined ? {} : { advanced: params.filter.advanced }),
      ...(params.filter.numberFrom === undefined ? {} : { numberFrom: params.filter.numberFrom }),
      ...(params.filter.numberTo === undefined ? {} : { numberTo: params.filter.numberTo }),
      search: params.filter.search,
      status: params.filter.status,
      until: period.until.toISOString(),
    }
    const { created, record } = await repository.request({
      companyId: context.companyId,
      correlationId: params.correlationId,
      filter,
      idempotencyKey: buildContractorProofExportIdempotencyKey({
        companyId: context.companyId,
        filter,
        scopeSignature,
        userId: context.userId,
      }),
      membershipId: context.membershipId,
      newId: newId(),
      now: clock(),
      proofCount,
      scopeSignature,
      scopeTaxIds: scope.taxIds,
      userId: context.userId,
    })
    return { created, view: toContractorProofExportView(record) }
  }
}
