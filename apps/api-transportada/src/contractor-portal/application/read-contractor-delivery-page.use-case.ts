/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { encodeContractorDeliveryCursor } from '../domain/contractor-delivery-cursor.policy.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type {
  ContractorDeliveryPage,
  ContractorPortalRepositoryPort,
} from './contractor-portal.types.js'
import { CONTRACTOR_DELIVERY_LIMIT } from './read-contractor-deliveries.use-case.js'
import type { ContractorDeliveryPosition } from './contractor-portal.types.js'
import type { ContractorDeliveryStatusFilter } from '../infrastructure/contractor-delivery-stage.support.js'

export type ReadContractorDeliveryPageUseCase = (input: {
  readonly after: ContractorDeliveryPosition | undefined
  readonly context: CompanyContext
  readonly period: ContractorDeliveryPeriod
  readonly search?: string | undefined
  readonly status?: ContractorDeliveryStatusFilter | undefined
}) => Promise<ContractorDeliveryPage>

/** ADR-0050 §4: o escopo sai da conta; cursor e período só dizem onde e quando, nunca de quem. */
export function createReadContractorDeliveryPageUseCase(dependencies: {
  readonly clock?: () => Date
  readonly repository: ContractorPortalRepositoryPort
}): ReadContractorDeliveryPageUseCase {
  return async ({ after, context, period, search, status }) => {
    const scope = await dependencies.repository.resolveScope({ context })
    const page = await dependencies.repository.listDeliveryPage({
      after,
      context,
      limit: CONTRACTOR_DELIVERY_LIMIT,
      now: dependencies.clock?.() ?? new Date(),
      period,
      scope,
      search,
      status,
    })

    return {
      deliveries: page.deliveries,
      nextCursor: page.last === undefined ? null : encodeContractorDeliveryCursor(page.last),
    }
  }
}
