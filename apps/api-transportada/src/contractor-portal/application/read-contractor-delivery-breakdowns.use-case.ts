/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 C1: os recortes do relatório. Como o resumo, recebe vínculo (via `resolveScope`), nunca documento.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { CONTRACTOR_INACTIVE_RECIPIENT_DAYS_DEFAULT } from '../domain/contractor-delivery-breakdown.policy.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorDeliveryBreakdowns } from './contractor-delivery-breakdown.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

export type ReadContractorDeliveryBreakdownsUseCase = (input: {
  readonly context: CompanyContext
  readonly period: ContractorDeliveryPeriod
}) => Promise<ContractorDeliveryBreakdowns>

export function createReadContractorDeliveryBreakdownsUseCase(dependencies: {
  readonly clock: () => Date
  readonly repository: ContractorPortalRepositoryPort
}): ReadContractorDeliveryBreakdownsUseCase {
  return async ({ context, period }) => {
    const scope = await dependencies.repository.resolveScope({ context })

    return dependencies.repository.summarizeBreakdowns({
      context,
      inactiveDays: CONTRACTOR_INACTIVE_RECIPIENT_DAYS_DEFAULT,
      now: dependencies.clock(),
      period,
      scope,
    })
  }
}
