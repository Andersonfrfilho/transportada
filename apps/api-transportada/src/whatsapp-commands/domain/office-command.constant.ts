/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355: limites e vocabulário fechado dos comandos do grupo do escritório.
 */

/** Teto de números (distintos) por comando `emitir`; a faixa é contada antes de ser expandida. */
export const OFFICE_COMMAND_MAX_NUMBERS = 500

/** Alfabeto do código curto da prévia: sem `I`, `L`, `O`, `0` e `1`, que se confundem no celular. */
export const OFFICE_SHORT_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const OFFICE_SHORT_CODE_LENGTH = 4

/** Prazos de vencimento que `faturar` aceita, em dias. */
export const OFFICE_BILLING_DUE_DAYS = [7, 15, 30] as const
export type OfficeBillingDueDays = (typeof OFFICE_BILLING_DUE_DAYS)[number]

/** Limite de `emitir` por remetente: 5 por janela de 1 minuto; o resto da janela fica em silêncio. */
export const OFFICE_GROUP_PREVIEWS_PER_WINDOW = 5
export const OFFICE_GROUP_PREVIEW_WINDOW_MS = 60_000
