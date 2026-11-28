/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 345 T2.4: a empresa escolhe quem emite a NFS-e. A trava de "nacional exige certificado válido" e
 * a auditoria moram no repositório, dentro da mesma transação da gravação.
 */
import type {
  NfseProviderSettings,
  NfseProviderSettingsPort,
  SaveNfseProviderSettingsParams,
} from './nfse-provider-settings.port.js'

type Dependencies = { readonly settings: NfseProviderSettingsPort }

export function createGetNfseProviderSettingsUseCase(dependencies: Dependencies): {
  readonly execute: (params: { readonly companyId: string }) => Promise<NfseProviderSettings>
} {
  return { execute: (params) => dependencies.settings.find({ companyId: params.companyId }) }
}

export function createSaveNfseProviderSettingsUseCase(dependencies: Dependencies): {
  readonly execute: (params: SaveNfseProviderSettingsParams) => Promise<NfseProviderSettings>
} {
  return { execute: (params) => dependencies.settings.save(params) }
}
