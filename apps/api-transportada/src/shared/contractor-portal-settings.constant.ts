/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B4: os padrões e os limites da configuração "Portal do contratante". Sem linha da empresa, tudo
 * vale desligado (o produto não anuncia o que a equipe ainda não ligou) e o prazo de inativo é de 30 dias.
 */

export const CONTRACTOR_PORTAL_INACTIVE_DAYS_DEFAULT = 30
export const CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN = 1
export const CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX = 365

export const CONTRACTOR_PORTAL_SETTINGS_DEFAULT = {
  assistantEnabled: false,
  coverageCitiesEnabled: false,
  inactiveRecipientDays: CONTRACTOR_PORTAL_INACTIVE_DAYS_DEFAULT,
  recommendationsEnabled: false,
} as const

export const CONTRACTOR_PORTAL_SETTINGS_CHANGED_ACTION = 'company-contractor-portal.changed'
export const CONTRACTOR_PORTAL_SETTINGS_AUDIT_TARGET_TYPE = 'company_contractor_portal_settings'
export const CONTRACTOR_PORTAL_SETTINGS_AUDIT_PERMISSION = 'settings.manage'
