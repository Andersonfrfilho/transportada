/* Copyright (c) 2026 Ada Technology. MIT License. */
import { hasExactKeys } from '@/modules/shared/objectKeys.service'

import {
  isBoolean,
  isNullableString,
  isOneOf,
  isUnsignedInteger,
} from './nfseInvoiceGuards.validation'

export const NFSE_PROVIDERS = ['nacional', 'nota_rp'] as const
export type NfseProvider = (typeof NFSE_PROVIDERS)[number]

export type NfseProviderSettings = Readonly<{
  certificate: Readonly<{ expiresAt: null | string; ready: boolean }>
  fiscalEnvironment: 'homologation' | 'production'
  profiles: Readonly<{ active: number; withoutNationalTaxation: number }>
  provider: NfseProvider
  updatedAt: null | string
}>

export type NfseProviderBlocker =
  | 'certificateMissing'
  | 'noActiveProfile'
  | 'profilesWithoutNationalCode'

const SETTINGS_KEYS = [
  'certificate',
  'fiscalEnvironment',
  'profiles',
  'provider',
  'updatedAt',
] as const

/** Resposta fora da forma combinada é recusada inteira: a tela não mostra "pronto" sobre dado incerto. */
export function toNfseProviderSettings(value: unknown): NfseProviderSettings | null {
  if (!hasExactKeys(value, SETTINGS_KEYS)) return null
  const certificate = value['certificate']
  const profiles = value['profiles']
  if (
    !hasExactKeys(certificate, ['expiresAt', 'ready']) ||
    !hasExactKeys(profiles, ['active', 'withoutNationalTaxation'])
  ) {
    return null
  }
  if (
    !isNullableString(certificate['expiresAt']) ||
    !isBoolean(certificate['ready']) ||
    !isUnsignedInteger(profiles['active']) ||
    !isUnsignedInteger(profiles['withoutNationalTaxation']) ||
    !isOneOf(value['provider'], NFSE_PROVIDERS) ||
    !isOneOf(value['fiscalEnvironment'], ['homologation', 'production'] as const) ||
    !isNullableString(value['updatedAt'])
  ) {
    return null
  }
  return value as unknown as NfseProviderSettings
}

/**
 * O que impede a emissão pelo nacional hoje. A API só recusa a troca sem certificado; os perfis sem o
 * código nacional não travam a troca, mas travam a nota — por isso a tela os lista antes de confirmar.
 */
export function resolveNfseProviderBlockers(
  settings: NfseProviderSettings,
): readonly NfseProviderBlocker[] {
  const blockers: NfseProviderBlocker[] = []
  if (!settings.certificate.ready) blockers.push('certificateMissing')
  if (settings.profiles.active === 0) blockers.push('noActiveProfile')
  else if (settings.profiles.withoutNationalTaxation > 0)
    blockers.push('profilesWithoutNationalCode')
  return blockers
}
