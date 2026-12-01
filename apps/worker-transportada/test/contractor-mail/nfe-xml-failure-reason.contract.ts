/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2: o motivo da falha do envio vira o motivo do registro do XML da NF-e, sempre dentro da lista fechada
 * `NFE_XML_DELIVERY_REASONS` da API (a CHECK do banco recusa qualquer outro).
 */
import { describe, expect, test } from 'bun:test'

import { nfeXmlFailureReason } from '../../src/contractor-mail/infrastructure/drizzle-contractor-mail-outbound-worker.repository.js'
import { EMAIL_RECIPIENT_NOT_ALLOWED_ERROR_CODE } from '../../src/notification/infrastructure/email-recipient-allowlist.js'

describe('motivo da falha do XML da NF-e (spec 349 T2)', () => {
  test.each([
    ['attachment_unavailable', 'xml_unavailable'],
    [EMAIL_RECIPIENT_NOT_ALLOWED_ERROR_CODE, 'recipient_not_allowed'],
    ['invalid_recipients', 'send_failed'],
    ['provider_unauthorized', 'send_failed'],
    ['sandbox_disabled', 'send_failed'],
    [undefined, 'send_failed'],
  ] as const)('%s → %s', (reason, expected) => {
    expect(nfeXmlFailureReason(reason)).toBe(expected)
  })
})
