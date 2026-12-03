/* Copyright (c) 2026 Ada Technology. MIT License. */

/**
 * Cópia por valor dos limites da API (`CONTRACTOR_PORTAL_INACTIVE_DAYS_*`, spec 354 B4): o contrato
 * `contractor-portal-settings-panel.contract.ts` lê o arquivo da API e reprova se um número divergir.
 */
export const CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN = 1
export const CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX = 365

export type ContractorPortalSettingsBody = Readonly<{
  assistantEnabled: boolean
  coverageCitiesEnabled: boolean
  inactiveRecipientDays: number
  recommendationsEnabled: boolean
}>

export type ContractorPortalSettings = ContractorPortalSettingsBody &
  Readonly<{ updatedAt: string | null }>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isContractorPortalSettings(value: unknown): value is ContractorPortalSettings {
  return (
    isRecord(value) &&
    typeof value.assistantEnabled === 'boolean' &&
    typeof value.coverageCitiesEnabled === 'boolean' &&
    typeof value.recommendationsEnabled === 'boolean' &&
    typeof value.inactiveRecipientDays === 'number' &&
    (value.updatedAt === null || typeof value.updatedAt === 'string')
  )
}

export function isContractorPortalSettingsResponse(
  value: unknown,
): value is Readonly<{ data: ContractorPortalSettings }> {
  return isRecord(value) && 'data' in value && isContractorPortalSettings(value.data)
}

/** O prazo digitado vira número só se for inteiro dentro dos limites; senão a tela não deixa gravar. */
export function parseInactiveRecipientDays(text: string): number | undefined {
  if (!/^\d{1,3}$/u.test(text.trim())) return undefined
  const days = Number(text.trim())
  if (days < CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN) return undefined
  if (days > CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX) return undefined
  return days
}
