/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { NfeCorrectionLetterXmlInvalidError } from '../../src/nfe-correction-letters/domain/nfe-correction-letter.error.js'
import { parseCorrectionLetterXml } from '../../src/nfe-correction-letters/infrastructure/nfe-correction-letter-xml.mapper.js'
import {
  buildSyntheticCorrectionLetterXml,
  SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY,
} from '../fixtures/correction-letter-xml.fixture.js'

describe('parseCorrectionLetterXml', () => {
  test('reads the event and the registration out of the procEventoNFe', () => {
    const document = parseCorrectionLetterXml(buildSyntheticCorrectionLetterXml({ sequence: 2 }))

    expect(document).toEqual({
      accessKey: SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY,
      authorTaxId: '12345678000199',
      conditionsOfUse: expect.stringContaining('Carta de Correcao e disciplinada'),
      correctionText: 'Onde se le Transportadora Errada Ltda, leia-se Transportadora Certa Ltda.',
      environment: 'production',
      number: '1',
      occurredAt: '2026-12-01T10:30:00-03:00',
      protocol: '135260000000777',
      registeredAt: '2026-12-01T10:31:07-03:00',
      sequence: '2',
      series: '1',
    })
  })

  test('takes number and series from the access key, without the leading zeros', () => {
    const document = parseCorrectionLetterXml(buildSyntheticCorrectionLetterXml())

    expect(document.number).toBe('1')
    expect(document.series).toBe('1')
  })

  test('accepts the XML with or without namespace', () => {
    const withNamespace = parseCorrectionLetterXml(buildSyntheticCorrectionLetterXml())
    const withoutNamespace = parseCorrectionLetterXml(
      buildSyntheticCorrectionLetterXml({ namespace: false }),
    )

    expect(withoutNamespace).toEqual(withNamespace)
  })

  test('accepts a namespace prefix on every element', () => {
    const prefixed = buildSyntheticCorrectionLetterXml({ namespace: false })
      .replace(/<(\/?)([A-Za-z]+)/gu, '<$1nfe:$2')
      .replace(
        '<nfe:procEventoNFe',
        '<nfe:procEventoNFe xmlns:nfe="http://www.portalfiscal.inf.br/nfe"',
      )

    expect(parseCorrectionLetterXml(prefixed).correctionText).toContain('Transportadora Certa')
  })

  test('reads a bare evento, and leaves the protocol empty', () => {
    const document = parseCorrectionLetterXml(
      buildSyntheticCorrectionLetterXml({ envelope: false }),
    )

    expect(document.protocol).toBe('')
    expect(document.registeredAt).toBe('')
    expect(document.sequence).toBe('1')
  })

  test('marks homologation', () => {
    expect(
      parseCorrectionLetterXml(buildSyntheticCorrectionLetterXml({ environment: '2' })).environment,
    ).toBe('homologation')
  })

  test('does not claim production when the XML has no environment', () => {
    const xml = buildSyntheticCorrectionLetterXml().replaceAll('<tpAmb>1</tpAmb>', '')

    expect(parseCorrectionLetterXml(xml).environment).toBe('unknown')
  })

  test('refuses what is not a well formed correction letter, naming only the element', () => {
    expect(() => parseCorrectionLetterXml('<procEventoNFe>')).toThrow(
      NfeCorrectionLetterXmlInvalidError,
    )
    expect(() => parseCorrectionLetterXml('<outro/>')).toThrow(NfeCorrectionLetterXmlInvalidError)
    expect(() =>
      parseCorrectionLetterXml(
        buildSyntheticCorrectionLetterXml().replace(/<xCorrecao>.*<\/xCorrecao>/u, ''),
      ),
    ).toThrow('missing element xCorrecao')
  })
})
