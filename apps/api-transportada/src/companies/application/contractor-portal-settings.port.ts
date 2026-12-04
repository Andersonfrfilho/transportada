/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
export type ContractorPortalSettingsValues = {
  readonly assistantEnabled: boolean
  readonly coverageCitiesEnabled: boolean
  readonly inactiveRecipientDays: number
  readonly recommendationsEnabled: boolean
}

export type ContractorPortalStoredSettings = ContractorPortalSettingsValues & {
  /** Nulo enquanto nenhuma pessoa mudou a configuração. */
  readonly updatedAt: Date | null
}

export type SaveContractorPortalSettingsParams = ContractorPortalSettingsValues & {
  readonly companyId: string
  readonly correlationId: string
  readonly ipAddress: string
  readonly userId: string
}

/** `save` grava a auditoria (antes e depois) na mesma transação, e só quando algum valor muda. */
export type ContractorPortalSettingsPort = {
  find(params: { readonly companyId: string }): Promise<ContractorPortalStoredSettings>
  save(params: SaveContractorPortalSettingsParams): Promise<ContractorPortalStoredSettings>
}
