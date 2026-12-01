/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type {
  ContractorDelivery,
  ContractorDeliveryEvents,
  ContractorPortalRepositoryPort,
  ContractorScheduleTarget,
} from '../application/contractor-portal.types.js'
import {
  canContractorConverse,
  resolveContractorConversationScope,
  resolveContractorScope,
  type ContractorScope,
} from '../domain/contractor-scope.policy.js'
import {
  isBatchWithinScope,
  listContractorBatchIds,
  listContractorBindings,
  listContractorProfileCompanies,
} from './contractor-binding.query.js'
import { findContractorDeliveryEvents } from './contractor-delivery-events.query.js'
import {
  findScheduleTargetByAccessKey,
  listContractorDeliveries,
} from './contractor-delivery.query.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

export class DrizzleContractorPortalRepository implements ContractorPortalRepositoryPort {
  public constructor(private readonly database: Database) {}

  public async findScheduleTarget(input: {
    readonly accessKey: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<ContractorScheduleTarget | null> {
    return findScheduleTargetByAccessKey(this.database, {
      accessKey: input.accessKey,
      companyId: input.context.companyId,
      scope: input.scope,
    })
  }

  public async listDeliveryEvents(input: {
    readonly accessKey: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<ContractorDeliveryEvents | null> {
    return findContractorDeliveryEvents(this.database, {
      accessKey: input.accessKey,
      companyId: input.context.companyId,
      scope: input.scope,
    })
  }

  public async isBatchWithinScope(input: {
    readonly batchId: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<boolean> {
    return isBatchWithinScope(this.database, {
      batchId: input.batchId,
      companyId: input.context.companyId,
      contractorIds: input.scope.contractorIds,
    })
  }

  public async listBatchIds(input: {
    readonly context: CompanyContext
    readonly limit: number
    readonly scope: ContractorScope
  }): Promise<readonly string[]> {
    return listContractorBatchIds(this.database, {
      companyId: input.context.companyId,
      contractorIds: input.scope.contractorIds,
      limit: input.limit,
    })
  }

  public async listDeliveries(input: {
    readonly context: CompanyContext
    readonly limit: number
    readonly scope: ContractorScope
  }): Promise<readonly ContractorDelivery[]> {
    return listContractorDeliveries(this.database, {
      companyId: input.context.companyId,
      limit: input.limit,
      scope: input.scope,
    })
  }

  public async listProfileCompanies(input: {
    readonly context: CompanyContext
  }): Promise<readonly { readonly displayName: string; readonly taxId: string }[]> {
    return listContractorProfileCompanies(this.database, {
      companyId: input.context.companyId,
      membershipId: input.context.membershipId,
    })
  }

  public async resolveScope(input: { readonly context: CompanyContext }): Promise<ContractorScope> {
    const bindings = await listContractorBindings(this.database, {
      companyId: input.context.companyId,
      membershipId: input.context.membershipId,
    })

    return resolveContractorScope(bindings)
  }

  /** Spec 348 D21: o recorte de conversa e decisão de ocorrência — 403 sem cliente autorizado. */
  public async resolveConversationScope(input: {
    readonly context: CompanyContext
  }): Promise<ContractorScope> {
    const bindings = await listContractorBindings(this.database, {
      companyId: input.context.companyId,
      membershipId: input.context.membershipId,
    })

    return resolveContractorConversationScope(bindings)
  }

  /** Spec 348 D21: o que a tela do portal precisa saber para mostrar ou esconder conversa e decisão. */
  public async readPermissions(input: {
    readonly context: CompanyContext
  }): Promise<{ readonly occurrenceConversation: boolean }> {
    const bindings = await listContractorBindings(this.database, {
      companyId: input.context.companyId,
      membershipId: input.context.membershipId,
    })

    return { occurrenceConversation: canContractorConverse(bindings) }
  }
}
