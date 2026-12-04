/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 C1: os recortes do relatório. Como o resumo, recebe vínculo (via `resolveScope`), nunca documento.
 */
import type { ContractorPortalSettingsPort } from '../../companies/application/contractor-portal-settings.port.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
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
  readonly settings: ContractorPortalSettingsPort
}): ReadContractorDeliveryBreakdownsUseCase {
  return async ({ context, period }) => {
    const [scope, settings] = await Promise.all([
      dependencies.repository.resolveScope({ context }),
      dependencies.settings.find({ companyId: context.companyId }),
    ])

    return dependencies.repository.summarizeBreakdowns({
      context,
      inactiveDays: settings.inactiveRecipientDays,
      now: dependencies.clock(),
      period,
      scope,
    })
  }
}
