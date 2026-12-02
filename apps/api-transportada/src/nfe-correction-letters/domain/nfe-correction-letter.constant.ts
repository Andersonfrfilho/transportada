/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */

/** O tipo do evento de carta de correção (CC-e) no layout da NF-e. */
export const CORRECTION_LETTER_EVENT_TYPE = '110110'

export const CORRECTION_LETTER_PDF_CONTENT_TYPE = 'application/pdf'
export const CORRECTION_LETTER_XML_CONTENT_TYPE = 'application/xml'

/** `cStat` de evento aceito pela SEFAZ (135 registrado e vinculado, 136 registrado). */
export const CORRECTION_LETTER_REGISTERED_STATUS_CODES = ['135', '136'] as const
