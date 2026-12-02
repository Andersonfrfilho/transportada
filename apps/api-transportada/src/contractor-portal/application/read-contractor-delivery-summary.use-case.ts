/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type {
  ContractorDeliverySummary,
  ContractorPortalRepositoryPort,
} from './contractor-portal.types.js'

export type ReadContractorDeliverySummaryUseCase = (input: {
  readonly context: CompanyContext
  readonly period: ContractorDeliveryPeriod
}) => Promise<ContractorDeliverySummary>

/** O resumo recebe vínculo (via `resolveScope`), nunca documento: mesma regra da lista. */
export function createReadContractorDeliverySummaryUseCase(dependencies: {
  readonly clock: () => Date
  readonly repository: ContractorPortalRepositoryPort
}): ReadContractorDeliverySummaryUseCase {
  return async ({ context, period }) => {
    const scope = await dependencies.repository.resolveScope({ context })

    return dependencies.repository.summarizeDeliveries({
      context,
      now: dependencies.clock(),
      period,
      scope,
    })
  }
}
