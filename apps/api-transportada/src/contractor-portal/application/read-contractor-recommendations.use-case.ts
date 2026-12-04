/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B1: os clientes atendidos da aba Recomendações. Recurso desligado na empresa responde 404 (não anuncia o
 * recurso) antes de qualquer consulta; o recorte sai de `resolveScope` e o prazo de inativo, da configuração da empresa.
 */
import type { ContractorPortalSettingsPort } from '../../companies/application/contractor-portal-settings.port.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { HTTP_ERROR } from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type {
  ContractorCoverageCity,
  ContractorServedRecipients,
  ListContractorServedRecipientsFilter,
} from './contractor-recommendation.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

export type ReadContractorServedRecipientsUseCase = (input: {
  readonly context: CompanyContext
  readonly filter: ListContractorServedRecipientsFilter
  readonly period: ContractorDeliveryPeriod
}) => Promise<ContractorServedRecipients>

type Dependencies = {
  readonly clock: () => Date
  readonly repository: ContractorPortalRepositoryPort
  readonly settings: ContractorPortalSettingsPort
}

export function createReadContractorServedRecipientsUseCase(
  dependencies: Dependencies,
): ReadContractorServedRecipientsUseCase {
  return async ({ context, filter, period }) => {
    const settings = await dependencies.settings.find({ companyId: context.companyId })
    if (!settings.recommendationsEnabled) throw new ApiError(HTTP_ERROR.notFound)
    const scope = await dependencies.repository.resolveScope({ context })

    return dependencies.repository.listServedRecipients({
      context,
      filter,
      inactiveDays: settings.inactiveRecipientDays,
      now: dependencies.clock(),
      period,
      scope,
    })
  }
}

export type ReadContractorCoverageCitiesUseCase = (input: {
  readonly context: CompanyContext
}) => Promise<readonly ContractorCoverageCity[]>

/** Cobertura é um recurso à parte (B2): precisa das recomendações **e** das cidades de cobertura ligadas. */
export function createReadContractorCoverageCitiesUseCase(
  dependencies: Dependencies,
): ReadContractorCoverageCitiesUseCase {
  return async ({ context }) => {
    const settings = await dependencies.settings.find({ companyId: context.companyId })
    if (!settings.recommendationsEnabled || !settings.coverageCitiesEnabled) {
      throw new ApiError(HTTP_ERROR.notFound)
    }
    const scope = await dependencies.repository.resolveScope({ context })

    return dependencies.repository.listCoverageCities({
      context,
      now: dependencies.clock(),
      scope,
    })
  }
}
