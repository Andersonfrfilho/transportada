/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { AdvancedFilterModel } from '../domain/contractor-proof-advanced-filter.policy.js'
import type { ContractorDeliveryStatusFilter } from '../infrastructure/contractor-delivery-stage.support.js'
import type {
  ContractorProofExportScopeKind,
  ContractorProofExportStatus,
} from '../../shared/contractor-proof-export.constant.js'

/** O filtro do pedido, já validado e com o período resolvido em instantes (o worker não reinterpreta datas). */
export type ContractorProofExportFilter = {
  /** Condições avançadas E/OU, gravadas como foram validadas; o worker as repete. */
  readonly advanced?: AdvancedFilterModel | undefined
  /** Lote pedido (1, 2, …) quando o filtro foi dividido em PDFs de `batchSize` comprovantes; ausente = o filtro inteiro. */
  readonly batch?: number | undefined
  readonly batchSize?: number | undefined
  readonly from: string
  readonly numberFrom?: number | undefined
  readonly numberTo?: number | undefined
  readonly search?: string | undefined
  readonly status?: ContractorDeliveryStatusFilter | undefined
  readonly until: string
}

/** A linha inteira, para a API decidir; nunca sai como está para o portal. */
export type ContractorProofExportRecord = {
  readonly createdAt: Date
  readonly expiresAt: Date | null
  readonly failureCode: string | null
  readonly filter: ContractorProofExportFilter
  readonly id: string
  readonly objectKey: string | null
  readonly proofCount: number
  readonly readyAt: Date | null
  readonly requestedByUserId: string
  readonly scopeKind: ContractorProofExportScopeKind
  readonly scopeSignature: string
  readonly scopeTaxIds: readonly string[]
  readonly status: ContractorProofExportStatus
}

export type RequestContractorProofExportRecordParams = {
  readonly companyId: string
  readonly correlationId: string
  readonly filter: ContractorProofExportFilter
  readonly idempotencyKey: string
  readonly membershipId: string
  readonly newId: string
  readonly now: Date
  readonly proofCount: number
  readonly scopeSignature: string
  readonly scopeTaxIds: readonly string[]
  readonly userId: string
}

/** O pedido como a equipe o lista: com o nome de quem pediu e dos clientes do vínculo (`null` no escopo de todos). */
export type ContractorProofExportAdminRecord = ContractorProofExportRecord & {
  readonly contractorNames: string | null
  readonly requesterName: string | null
}

export type ContractorProofExportPage = {
  readonly rows: readonly ContractorProofExportAdminRecord[]
  readonly total: number
}

export type ContractorProofExportRetryOutcome = 'not_found' | 'not_retryable' | 'requeued'

export type ContractorProofExportRetryItem = {
  readonly id: string
  readonly newId: string | null
  readonly outcome: ContractorProofExportRetryOutcome
}

export type ContractorProofExportRepositoryPort = {
  /** O pedido, ou o existente quando a chave ativa já está ocupada; pedido e outbox na mesma transação. */
  readonly request: (
    params: RequestContractorProofExportRecordParams,
  ) => Promise<{ readonly created: boolean; readonly record: ContractorProofExportRecord }>
  readonly findForUser: (params: {
    readonly companyId: string
    readonly id: string
    readonly userId: string
  }) => Promise<ContractorProofExportRecord | null>
  readonly listForUser: (params: {
    readonly companyId: string
    readonly limit: number
    readonly userId: string
  }) => Promise<readonly ContractorProofExportRecord[]>
  readonly listForCompany: (params: {
    readonly companyId: string
    readonly from: Date | undefined
    readonly page: number
    readonly perPage: number
    readonly search: string | undefined
    readonly status: ContractorProofExportStatus | undefined
    readonly until: Date | undefined
  }) => Promise<ContractorProofExportPage>
  /** Cria o pedido novo de cada `failed`/`expired` da empresa a partir do recorte gravado, com auditoria por item. */
  readonly retryMany: (params: {
    readonly actorUserId: string
    readonly companyId: string
    readonly correlationId: string
    readonly ids: readonly string[]
    readonly newIds: readonly string[]
    readonly now: Date
  }) => Promise<readonly ContractorProofExportRetryItem[]>
  /** Auditoria do "gerar de novo" feito pelo próprio contratante. */
  readonly auditRetry: (params: {
    readonly actorUserId: string
    readonly companyId: string
    readonly correlationId: string
    readonly exportId: string
    readonly newExportId: string
  }) => Promise<void>
}

/** O que o portal lê do próprio pedido: nunca objeto, recorte nem documento. */
export type ContractorProofExportView = {
  readonly createdAt: string
  readonly expiresAt: string | null
  readonly failureCode: string | null
  readonly filter: {
    readonly batch?: number | null
    readonly batchSize?: number | null
    readonly from: string
    readonly until: string
  }
  readonly id: string
  readonly proofCount: number
  readonly readyAt: string | null
  readonly status: ContractorProofExportStatus
}
