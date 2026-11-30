/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { NfseDanfseXmlInvalidError } from '../../src/nfse-invoices/domain/nfse-export.error.js'
import {
  createNfseGeneratedPdfGateway,
  NFSE_GENERATED_PDF_NOTICE,
  type NfseDanfseRenderer,
} from '../../src/nfse-invoices/infrastructure/nfse-generated-pdf.gateway.js'

const COMPANY_ID = '11111111-1111-4111-8111-111111111111'
const XML_LOCATION = { bucket: 'fiscal', key: 'nfse/x.xml' }
const LOGO = Buffer.from('logo-bytes')

function setup(renderer: NfseDanfseRenderer, logo: Buffer | null = LOGO) {
  const stored: string[] = []
  const finds: string[] = []
  const gateway = createNfseGeneratedPdfGateway({
    logos: {
      async find({ companyId }) {
        finds.push(companyId)
        return logo === null
          ? null
          : { byteSize: 1, bytes: logo, mimeType: 'image/png', sha256: '', updatedAt: new Date() }
      },
      async remove() {
        return false
      },
      async save() {
        throw new Error('unused')
      },
    },
    renderer,
    storage: {
      async getObjectStream() {
        return new Response('<NFSe/>').body as ReadableStream<Uint8Array>
      },
      async storeObject(input) {
        stored.push(input.key)
      },
    },
  })
  return { finds, gateway, stored }
}

describe('PDF da NFS-e gerado pelo SDK fiscal', () => {
  test('o renderer recebe o XML autorizado, o logo da empresa dona da nota e o aviso', async () => {
    const calls: { logo: Buffer | null; notice: string; xml: string }[] = []
    const { finds, gateway, stored } = setup(async (input) => {
      calls.push(input)
      return { bytes: Buffer.from('%PDF-fake') }
    })

    const target = await gateway.generate({ companyId: COMPANY_ID, xmlLocation: XML_LOCATION })

    expect(finds).toEqual([COMPANY_ID])
    expect(calls).toEqual([{ logo: LOGO, notice: NFSE_GENERATED_PDF_NOTICE, xml: '<NFSe/>' }])
    expect(target).toEqual({ bucket: 'fiscal', key: 'nfse/x.xml.danfse.pdf' })
    expect(stored).toEqual(['nfse/x.xml.danfse.pdf'])
  })

  test('empresa sem logo cadastrado gera o PDF sem marca, sem falhar', async () => {
    const calls: (Buffer | null)[] = []
    const { gateway } = setup(async (input) => {
      calls.push(input.logo)
      return { bytes: Buffer.from('%PDF-fake') }
    }, null)

    await gateway.generate({ companyId: COMPANY_ID, xmlLocation: XML_LOCATION })

    expect(calls).toEqual([null])
  })

  test('XML recusado pelo SDK vira o erro 422 da API, só com o motivo estrutural', async () => {
    const { gateway } = setup(async () => {
      throw new Error('NFSE_DANFSE_XML_INVALID: missing infNFSe')
    })

    await expect(
      gateway.generate({ companyId: COMPANY_ID, xmlLocation: XML_LOCATION }),
    ).rejects.toBeInstanceOf(NfseDanfseXmlInvalidError)
  })
})
