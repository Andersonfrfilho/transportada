/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B4: o que o portal oferece à empresa do contexto. Lê só a configuração da empresa (nada do contratante).
 */
import type { ContractorPortalSettingsPort } from '../../companies/application/contractor-portal-settings.port.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'

export type ContractorPortalFeatures = {
  readonly assistantEnabled: boolean
  readonly coverageCitiesEnabled: boolean
  readonly inactiveRecipientDays: number
  readonly recommendationsEnabled: boolean
}

export type ReadContractorPortalFeaturesUseCase = (input: {
  readonly context: CompanyContext
}) => Promise<ContractorPortalFeatures>

export function createReadContractorPortalFeaturesUseCase(dependencies: {
  readonly settings: ContractorPortalSettingsPort
}): ReadContractorPortalFeaturesUseCase {
  return async ({ context }) => {
    const settings = await dependencies.settings.find({ companyId: context.companyId })

    return {
      assistantEnabled: settings.assistantEnabled,
      coverageCitiesEnabled: settings.coverageCitiesEnabled,
      inactiveRecipientDays: settings.inactiveRecipientDays,
      recommendationsEnabled: settings.recommendationsEnabled,
    }
  }
}
