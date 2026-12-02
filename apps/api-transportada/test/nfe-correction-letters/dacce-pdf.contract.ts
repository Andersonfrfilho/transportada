/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import {
  buildDacceSheet,
  DACCE_HOMOLOGATION_LEGEND,
} from '../../src/nfe-correction-letters/domain/dacce-layout.policy.js'
import { NfeCorrectionLetterXmlInvalidError } from '../../src/nfe-correction-letters/domain/nfe-correction-letter.error.js'
import { createDaccePdfGateway } from '../../src/nfe-correction-letters/infrastructure/dacce-pdf.gateway.js'
import { parseCorrectionLetterXml } from '../../src/nfe-correction-letters/infrastructure/nfe-correction-letter-xml.mapper.js'
import { buildSyntheticCorrectionLetterXml } from '../fixtures/correction-letter-xml.fixture.js'

const PDF_HEADER = '%PDF-'
const PDF_TRAILER = '%%EOF'

/** O pdfkit grava o texto em hex dentro de arrays TJ: remontar é o único jeito de conferir o papel. */
function extractDrawnText(bytes: Buffer): string {
  const runs = bytes.toString('latin1').match(/\[[^\]]*\]\s*TJ/gu) ?? []
  return runs
    .map((run) =>
      (run.match(/<[0-9a-fA-F]*>/gu) ?? [])
        .map((chunk) => Buffer.from(chunk.slice(1, -1), 'hex').toString('latin1'))
        .join(''),
    )
    .join('\n')
}

describe('buildDacceSheet', () => {
  const sheet = buildDacceSheet(
    parseCorrectionLetterXml(buildSyntheticCorrectionLetterXml({ sequence: 2 })),
  )

  test('titles the paper and formats the key, the emitter and the registration', () => {
    expect(sheet.title).toBe('DACCE')
    expect(sheet.subtitle).toContain('CARTA DE CORREÇÃO ELETRÔNICA')
    expect(sheet.accessKeyGrouped).toBe('3526 0712 3456 7800 0199 5500 1000 0000 0110 0000 0013')
    expect(sheet.barcodeValue).toBe('35260712345678000199550010000000011000000013')
    expect(sheet.emitter.lines).toEqual(['CNPJ 12.345.678/0001-99'])
    expect(sheet.protocol).toBe('135260000000777 - 01/12/2026 10:31:07')
    expect(sheet.metaLine).toContain('NF-E NÚMERO 1')
    expect(sheet.metaLine).toContain('SÉRIE 1')
    expect(sheet.metaLine).toContain('SEQUÊNCIA 2')
    expect(sheet.metaLine).toContain('EVENTO 01/12/2026 10:30:00')
  })

  test('carries the correction text and the conditions of use, long text allowed to wrap', () => {
    const textOf = (title: string) =>
      sheet.sections.find((section) => section.title === title)?.rows[0]?.fields[0]
    const correction = textOf('CORREÇÃO')
    const conditions = textOf('CONDIÇÕES DE USO')

    expect(correction?.value).toContain('Transportadora Certa Ltda')
    expect(correction?.multiline).toBe(true)
    expect(conditions?.value).toContain('Carta de Correcao e disciplinada')
    expect(conditions?.multiline).toBe(true)
  })

  test('leaves the protocol out when the XML has no SEFAZ return, and prints no legend in production', () => {
    const bare = buildDacceSheet(
      parseCorrectionLetterXml(buildSyntheticCorrectionLetterXml({ envelope: false })),
    )

    expect(bare.protocol).toBeUndefined()
    expect(bare.legend).toBeUndefined()
  })

  test('prints no homologation legend when the environment is unknown', () => {
    const unknown = buildDacceSheet(
      parseCorrectionLetterXml(
        buildSyntheticCorrectionLetterXml().replaceAll('<tpAmb>1</tpAmb>', ''),
      ),
    )

    expect(unknown.legend).toBeUndefined()
  })

  test('says out loud when the environment is homologation', () => {
    const homologation = buildDacceSheet(
      parseCorrectionLetterXml(buildSyntheticCorrectionLetterXml({ environment: '2' })),
    )

    expect(homologation.legend).toBe(DACCE_HOMOLOGATION_LEGEND)
  })
})

describe('createDaccePdfGateway', () => {
  test('renders a PDF out of the stored XML', async () => {
    const gateway = createDaccePdfGateway({ compress: false })

    const document = await gateway.render({ xml: buildSyntheticCorrectionLetterXml() })
    const content = document.bytes.toString('latin1')

    expect(content.startsWith(PDF_HEADER)).toBe(true)
    expect(content.trimEnd().endsWith(PDF_TRAILER)).toBe(true)
    expect(document.pageCount).toBe(1)
  })

  test('prints what the inspector reads on the paper', async () => {
    const gateway = createDaccePdfGateway({ compress: false })

    const drawn = extractDrawnText(
      (await gateway.render({ xml: buildSyntheticCorrectionLetterXml({ sequence: 2 }) })).bytes,
    )

    expect(drawn).toContain('DACCE')
    expect(drawn).toContain('CARTA DE CORRE')
    expect(drawn).toContain('12.345.678/0001-99')
    expect(drawn).toContain('3526 0712 3456 7800 0199')
    expect(drawn).toContain('135260000000777')
    expect(drawn).toContain('Transportadora Certa Ltda')
    expect(drawn).toContain('disciplinada')
  })

  test('draws the access key barcode', async () => {
    const gateway = createDaccePdfGateway({ compress: false })

    const document = await gateway.render({ xml: buildSyntheticCorrectionLetterXml() })

    expect(document.bytes.toString('latin1')).toContain('/Subtype /Image')
  })

  test('refuses XML that is not a correction letter', async () => {
    const gateway = createDaccePdfGateway({ compress: false })

    expect(gateway.render({ xml: '<outro/>' })).rejects.toBeInstanceOf(
      NfeCorrectionLetterXmlInvalidError,
    )
  })
})
