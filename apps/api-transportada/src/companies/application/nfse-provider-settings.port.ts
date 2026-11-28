/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { NfseIssuanceProvider } from '../../database/nfse.schema.js'

/** Prontidão para emitir pelo nacional: o certificado A1 `cte` ativo e os perfis com o código nacional. */
export type NfseProviderSettings = {
  readonly certificate: { readonly expiresAt: Date | null; readonly ready: boolean }
  /** Ambiente fiscal do perfil da empresa; produção real só com ele e a instalação em produção. */
  readonly fiscalEnvironment: 'homologation' | 'production'
  readonly profiles: { readonly active: number; readonly withoutNationalTaxation: number }
  readonly provider: NfseIssuanceProvider
  /** Nulo enquanto nenhuma pessoa mudou o provedor. */
  readonly updatedAt: Date | null
}

export type SaveNfseProviderSettingsParams = {
  readonly companyId: string
  readonly correlationId: string
  readonly ipAddress: string
  readonly provider: NfseIssuanceProvider
  readonly userId: string
}

/** `save` grava a auditoria na mesma transação, e só quando o valor muda. */
export type NfseProviderSettingsPort = {
  find(params: { readonly companyId: string }): Promise<NfseProviderSettings>
  save(params: SaveNfseProviderSettingsParams): Promise<NfseProviderSettings>
}
