/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  ContractorAlreadyExistsError,
  ContractorNotFoundError,
} from '../domain/delivery-client.error.js'
import type {
  Contractor,
  ContractorListFilters,
  ContractorPage,
  ContractorRepositoryPort,
  ContractorWriteInput,
} from './contractor.port.js'

export type ContractorsUseCase = {
  create(input: {
    readonly context: CompanyContext
    readonly taxId: string
    readonly values: ContractorWriteInput
  }): Promise<Contractor>
  get(input: { readonly context: CompanyContext; readonly id: string }): Promise<Contractor>
  getByTaxId(input: {
    readonly context: CompanyContext
    readonly taxId: string
  }): Promise<Contractor>
  list(input: {
    readonly context: CompanyContext
    readonly filters: ContractorListFilters
  }): Promise<ContractorPage>
  /** Spec 348 D21: a chave do cliente para conversa e ocorrência pelo portal (`users.manage`). */
  setPortalConversation(input: {
    readonly context: CompanyContext
    readonly enabled: boolean
    readonly id: string
  }): Promise<Contractor>
  /** Spec 354 RF-B6: "Mostrar Coletas no portal" do cliente (`users.manage`), auditada. */
  setShowPickupsInPortal(input: {
    readonly context: CompanyContext
    readonly correlationId: string
    readonly enabled: boolean
    readonly id: string
  }): Promise<Contractor>
  update(input: {
    readonly context: CompanyContext
    readonly id: string
    readonly values: ContractorWriteInput
  }): Promise<Contractor>
}

export function createContractorsUseCase(dependencies: {
  readonly repository: ContractorRepositoryPort
}): ContractorsUseCase {
  const { repository } = dependencies

  return {
    async create({ context, taxId, values }) {
      const existing = await repository.findByTaxId({ companyId: context.companyId, taxId })
      if (existing !== null) throw new ContractorAlreadyExistsError(existing.id)

      return repository.create({ companyId: context.companyId, taxId, values })
    },
    async get({ context, id }) {
      const found = await repository.findById({ companyId: context.companyId, id })
      if (found === null) throw new ContractorNotFoundError()
      return found
    },
    async getByTaxId({ context, taxId }) {
      const found = await repository.findByTaxId({ companyId: context.companyId, taxId })
      if (found === null) throw new ContractorNotFoundError()
      return found
    },
    async list({ context, filters }) {
      return repository.list({ companyId: context.companyId, filters })
    },
    async setPortalConversation({ context, enabled, id }) {
      const updated = await repository.update({
        companyId: context.companyId,
        id,
        values: { portalConversationEnabled: enabled },
      })
      if (updated === null) throw new ContractorNotFoundError()
      return updated
    },
    async setShowPickupsInPortal({ context, correlationId, enabled, id }) {
      const updated = await repository.setShowPickupsInPortal({
        actorUserId: context.userId,
        companyId: context.companyId,
        correlationId,
        enabled,
        id,
      })
      if (updated === null) throw new ContractorNotFoundError()
      return updated
    },
    async update({ context, id, values }) {
      const updated = await repository.update({ companyId: context.companyId, id, values })
      if (updated === null) throw new ContractorNotFoundError()
      return updated
    },
  }
}
