/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B4: o que o portal oferece à empresa do contexto. A configuração é da empresa; só `pickupsEnabled` (RF-B6)
 * vem dos clientes do recorte da conta — ligado se **algum** estiver com "Mostrar Coletas no portal".
 */
import type { ContractorPortalSettingsPort } from '../../companies/application/contractor-portal-settings.port.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'

export type ContractorPortalFeatures = {
  readonly assistantEnabled: boolean
  readonly coverageCitiesEnabled: boolean
  readonly inactiveRecipientDays: number
  readonly pickupsEnabled: boolean
  readonly recommendationsEnabled: boolean
}

export type ReadContractorPortalFeaturesUseCase = (input: {
  readonly context: CompanyContext
}) => Promise<ContractorPortalFeatures>

export function createReadContractorPortalFeaturesUseCase(dependencies: {
  readonly readPickupsEnabled: (input: { readonly context: CompanyContext }) => Promise<boolean>
  readonly settings: ContractorPortalSettingsPort
}): ReadContractorPortalFeaturesUseCase {
  return async ({ context }) => {
    const [settings, pickupsEnabled] = await Promise.all([
      dependencies.settings.find({ companyId: context.companyId }),
      dependencies.readPickupsEnabled({ context }),
    ])

    return {
      assistantEnabled: settings.assistantEnabled,
      coverageCitiesEnabled: settings.coverageCitiesEnabled,
      inactiveRecipientDays: settings.inactiveRecipientDays,
      pickupsEnabled,
      recommendationsEnabled: settings.recommendationsEnabled,
    }
  }
}
