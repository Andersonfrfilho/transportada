/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
/** Versões da API da Nota RP: é o que a variável de ambiente escolhe. */
export const NFSE_NOTA_RP_API_VERSIONS = ['v2', 'v3'] as const
export type NfseNotaRpApiVersion = (typeof NFSE_NOTA_RP_API_VERSIONS)[number]
export const NFSE_PROVIDER_API_VERSIONS = ['v2', 'v3', 'nacional'] as const
export type NfseProviderApiVersion = (typeof NFSE_PROVIDER_API_VERSIONS)[number]

export const DEFAULT_NFSE_PROVIDER_API_VERSION: NfseNotaRpApiVersion = 'v2'
export const NFSE_NATIONAL_PROVIDER_API_VERSION: NfseProviderApiVersion = 'v3'

/**
 * Emissão direta no Sistema Nacional (spec 345, ADR 0117). Não é versão da Nota RP: é o provedor
 * da empresa, gravado por tentativa como as demais versões para que consulta e cancelamento sigam
 * o provedor que emitiu a nota.
 */
export const NFSE_DIRECT_NATIONAL_API_VERSION: NfseProviderApiVersion = 'nacional'
