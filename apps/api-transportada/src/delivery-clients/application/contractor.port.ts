/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type {
  ContractorClosingPeriod,
  DeliveryClientStatus,
} from '../../database/delivery-client.schema.js'

export type Contractor = {
  readonly closingPeriod: ContractorClosingPeriod
  readonly displayName: string
  readonly id: string
  readonly notes: string
  /** Spec 348 D21: o cliente pode conversar e tratar ocorrências pelo portal (junto com o vínculo). */
  readonly portalConversationEnabled: boolean
  readonly reportEmail: string
  /** Spec 354 RF-B6: a aba Coletas do portal aparece para este cliente. */
  readonly showPickupsInPortal: boolean
  readonly status: DeliveryClientStatus
  readonly taxId: string
}

export type ContractorPage = {
  readonly items: readonly Contractor[]
  readonly nextCursor: string | null
}

export type ContractorWriteInput = {
  readonly closingPeriod?: ContractorClosingPeriod
  readonly displayName?: string
  readonly notes?: string
  readonly reportEmail?: string
  readonly status?: DeliveryClientStatus
}

/**
 * Spec 348 D21: o que o repositório grava. `portalConversationEnabled` fica fora de
 * `ContractorWriteInput` de propósito — o PATCH do cadastro (`settings.manage`) não concede conversa;
 * só a rota própria, com `users.manage`.
 */
export type ContractorRepositoryWriteInput = ContractorWriteInput & {
  readonly portalConversationEnabled?: boolean
}

export type ContractorListFilters = {
  readonly cursor?: string
  readonly limit: number
  readonly nameContains?: string
  readonly status?: DeliveryClientStatus
}

export type ContractorRepositoryPort = {
  create(input: {
    readonly companyId: string
    readonly taxId: string
    readonly values: ContractorWriteInput
  }): Promise<Contractor>
  findById(input: { readonly companyId: string; readonly id: string }): Promise<Contractor | null>
  findByTaxId(input: {
    readonly companyId: string
    readonly taxId: string
  }): Promise<Contractor | null>
  list(input: {
    readonly companyId: string
    readonly filters: ContractorListFilters
  }): Promise<ContractorPage>
  /** Spec 354 RF-B6: grava a chave e audita antes/depois na mesma transação; `null` = cliente inexistente. */
  setShowPickupsInPortal(input: {
    readonly actorUserId: string
    readonly companyId: string
    readonly correlationId: string
    readonly enabled: boolean
    readonly id: string
  }): Promise<Contractor | null>
  update(input: {
    readonly companyId: string
    readonly id: string
    readonly values: ContractorRepositoryWriteInput
  }): Promise<Contractor | null>
}
