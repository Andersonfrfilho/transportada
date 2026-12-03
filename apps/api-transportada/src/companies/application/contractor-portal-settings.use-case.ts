/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B4: a equipe liga ou desliga o que o portal do contratante oferece. A empresa e o ator vêm só do
 * contexto autenticado.
 */
import type {
  ContractorPortalSettingsPort,
  ContractorPortalStoredSettings,
  SaveContractorPortalSettingsParams,
} from './contractor-portal-settings.port.js'

type Dependencies = { readonly settings: ContractorPortalSettingsPort }

export function createGetContractorPortalSettingsUseCase(dependencies: Dependencies): {
  readonly execute: (params: {
    readonly companyId: string
  }) => Promise<ContractorPortalStoredSettings>
} {
  return { execute: (params) => dependencies.settings.find({ companyId: params.companyId }) }
}

export function createSaveContractorPortalSettingsUseCase(dependencies: Dependencies): {
  readonly execute: (
    params: SaveContractorPortalSettingsParams,
  ) => Promise<ContractorPortalStoredSettings>
} {
  return { execute: (params) => dependencies.settings.save(params) }
}
