/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { buildNfseSheet } from '../../src/nfse-invoices/domain/danfse-layout.policy.js'
import { createDanfsePdfGateway } from '../../src/nfse-invoices/infrastructure/danfse-pdf.gateway.js'
import { createNfseGeneratedPdfGateway } from '../../src/nfse-invoices/infrastructure/nfse-generated-pdf.gateway.js'
import { parseNfseXmlForDanfse } from '../../src/nfse-invoices/infrastructure/nfse-xml.mapper.js'

import {
  DANFSE_ACCESS_KEY,
  DANFSE_SIMPLES_DESCRIPTION,
  DANFSE_SIMPLES_XML,
  DANFSE_XML,
} from './danfse.fixture.js'

describe('DANFSe gerado a partir do XML autorizado', () => {
  test('o mapper lê chave, número, partes, serviço e valores sem passar por float', () => {
    const document = parseNfseXmlForDanfse(DANFSE_XML)

    expect(document.accessKey).toBe(DANFSE_ACCESS_KEY)
    expect(document.number).toBe('7')
    expect(document.environment).toBe('production')
    expect(document.emitter.name).toBe('AFR FERNANDES TRANSPORTES E SERVICOS LTDA')
    expect(document.emitter.taxId).toBe('61156864000191')
    expect(document.taker.name).toBe('COMERCIAL ZARAGOZA IMP EXP LTDA')
    expect(document.taker.taxId).toBe('11222333000181')
    expect(document.service.description).toContain('20 NF-e')
    expect(document.service.nationalTaxationCode).toBe('160201')
    expect(document.amounts.service).toBe('1524.07')
    expect(document.amounts.issqn).toBe('30.48')
    expect(document.amounts.issqnRate).toBe('2.00')
  })

  test('ambGer 2 (Sefin Nacional) em produção real não põe a faixa de sem valor fiscal; o ambiente vem do tpAmb', () => {
    const production = parseNfseXmlForDanfse(
      DANFSE_XML.replace('<ambGer>1</ambGer>', '<ambGer>2</ambGer>'),
    )
    const simples = parseNfseXmlForDanfse(
      DANFSE_SIMPLES_XML.replace('<ambGer>1</ambGer>', '<ambGer>2</ambGer>'),
    )

    expect(production.environment).toBe('production')
    expect(simples.environment).toBe('production')
    expect(buildNfseSheet(simples).legend).toBeUndefined()
  })

  test('XML mal formado ou sem chave é recusado com erro nomeado', () => {
    expect(() => parseNfseXmlForDanfse('<NFSe><infNFSe>')).toThrow('NFSE_DANFSE_XML_INVALID')
    expect(() => parseNfseXmlForDanfse('<NFSe><infNFSe Id="NFS123"></infNFSe></NFSe>')).toThrow(
      'NFSE_DANFSE_XML_INVALID',
    )
  })

  test('a folha traz o aviso de homologação só quando o ambiente é restrito', () => {
    const production = buildNfseSheet(parseNfseXmlForDanfse(DANFSE_XML))
    const restricted = buildNfseSheet(
      parseNfseXmlForDanfse(DANFSE_XML.replace('<tpAmb>1</tpAmb>', '<tpAmb>2</tpAmb>')),
    )

    expect(production.legend).toBeUndefined()
    expect(restricted.legend).toContain('SEM VALOR FISCAL')
    expect(production.title).toBe('DANFSe')
    expect(production.barcodeValue).toBe(DANFSE_ACCESS_KEY)
  })

  test('a folha avisa que o PDF foi gerado pelo sistema e imprime os valores do XML', () => {
    const sheet = buildNfseSheet(parseNfseXmlForDanfse(DANFSE_XML))
    const text = JSON.stringify(sheet)

    expect(text).toContain('gerado pelo sistema')
    expect(sheet.emitter.lines.slice(0, 2).join(' ')).toContain('AFR FERNANDES')
    expect(sheet.emitter.lines.join(' ')).toContain('LTDA')
    expect(text).toContain('1.524,07')
    expect(text).toContain('30,48')
  })

  test('Simples Nacional real: sem ISS no XML, a folha mostra regime e carga, sem campo vazio', () => {
    const document = parseNfseXmlForDanfse(DANFSE_SIMPLES_XML)
    const sheet = buildNfseSheet(document)
    const text = JSON.stringify(sheet)

    expect(document.simplesNational).toBe(true)
    expect(document.amounts.approximateTaxRate).toBe('4.50')
    expect(document.service.description).toBe(DANFSE_SIMPLES_DESCRIPTION)
    expect(text).toContain('SIMPLES NACIONAL NA COMPETÊNCIA')
    expect(text).toContain('4,50%')
    expect(text).not.toContain('BASE DE CÁLCULO')
    expect(text).not.toContain('VALOR DO ISS')
    expect(sheet.emitter.lines.join(' ')).not.toContain('IM')
    expect(sheet.sections[3]?.rows[2]?.fields[0]?.multiline).toBe(true)
  })

  test('a descrição longa vira várias linhas no PDF, inteira', async () => {
    const result = await createDanfsePdfGateway({ compress: false }).render({
      xml: DANFSE_SIMPLES_XML,
    })
    const raw = result.bytes.toString('latin1')
    // O texto vai em hexadecimal no PDF: a última NF-e ("936737/2.") só existe se a descrição inteira foi desenhada.
    const hexOf = (value: string): string => Buffer.from(value, 'latin1').toString('hex')

    expect(raw).toContain(hexOf('936737/2.'))
    expect(result.pageCount).toBe(1)
  })

  test('o gateway devolve um PDF de verdade', async () => {
    const gateway = createDanfsePdfGateway({ compress: false })

    const result = await gateway.render({ xml: DANFSE_XML })

    expect(result.bytes.subarray(0, 4).toString('latin1')).toBe('%PDF')
    expect(result.pageCount).toBeGreaterThanOrEqual(1)
  })
})

describe('PDF gerado, guardado ao lado do XML', () => {
  test('lê o XML do bucket, desenha o PDF e grava em chave derivada do XML', async () => {
    const stored: { bucket: string; contentType: string; key: string; size: number }[] = []
    const gateway = createNfseGeneratedPdfGateway({
      renderer: createDanfsePdfGateway({ compress: false }),
      storage: {
        getObjectStream: () =>
          Promise.resolve(new Response(DANFSE_XML).body as ReadableStream<Uint8Array>),
        storeObject: (input) => {
          stored.push({
            bucket: input.bucket,
            contentType: input.contentType,
            key: input.key,
            size: input.contentLength,
          })
          return Promise.resolve(undefined)
        },
      },
    })

    const location = await gateway.generate({
      xmlLocation: { bucket: 'fiscal', key: 'nfse/7.xml' },
    })

    expect(location).toEqual({ bucket: 'fiscal', key: 'nfse/7.xml.danfse.pdf' })
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({ bucket: 'fiscal', contentType: 'application/pdf' })
    expect(stored[0]?.size).toBeGreaterThan(1000)
  })
})
