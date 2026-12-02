/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { NfeCorrectionLetterXmlInvalidError } from '../../src/nfe-correction-letters/domain/nfe-correction-letter.error.js'
import { createDaccePdfGateway } from '../../src/nfe-correction-letters/infrastructure/dacce-pdf.gateway.js'
import { buildSyntheticCorrectionLetterXml } from '../fixtures/correction-letter-xml.fixture.js'

const PDF_HEADER = '%PDF-'
const PDF_TRAILER = '%%EOF'

describe('createDaccePdfGateway', () => {
  test('renders a PDF out of the stored XML', async () => {
    const gateway = createDaccePdfGateway({ compress: false })

    const document = await gateway.render({ xml: buildSyntheticCorrectionLetterXml() })
    const content = document.bytes.toString('latin1')

    expect(content.startsWith(PDF_HEADER)).toBe(true)
    expect(content.trimEnd().endsWith(PDF_TRAILER)).toBe(true)
    expect(document.pageCount).toBe(1)
  })

  test('refuses XML that is not a correction letter with the app error and its message', async () => {
    const gateway = createDaccePdfGateway({ compress: false })

    const failure = await gateway.render({ xml: '<outro/>' }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(NfeCorrectionLetterXmlInvalidError)
    expect((failure as NfeCorrectionLetterXmlInvalidError).message).toBe(
      'Correction letter XML cannot be rendered: missing evento element',
    )
  })
})
