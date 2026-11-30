/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import {
  createDacteBarcodeGateway,
  type DacteBarcodeGateway,
} from '../../cte-issuance/infrastructure/dacte-barcode.gateway.js'
import { drawFiscalSheet, type FiscalSheetLogo } from '../../shared/fiscal-sheet.gateway.js'
import { buildNfseSheet } from '../domain/danfse-layout.policy.js'

import { parseNfseXmlForDanfse } from './nfse-xml.mapper.js'

export type DanfsePdfRenderInput = { readonly logo?: FiscalSheetLogo | null; readonly xml: string }

export type DanfsePdfDocument = { readonly bytes: Buffer; readonly pageCount: number }

export type DanfsePdfGateway = {
  readonly render: (input: DanfsePdfRenderInput) => Promise<DanfsePdfDocument>
}

export type CreateDanfsePdfGatewayOptions = {
  readonly barcodes?: DacteBarcodeGateway
  readonly compress?: boolean
}

/** Sem QR Code: o endereço de validação do Sistema Nacional não é publicado, e inventar um enganaria. */
export function createDanfsePdfGateway(options?: CreateDanfsePdfGatewayOptions): DanfsePdfGateway {
  const barcodes = options?.barcodes ?? createDacteBarcodeGateway()
  return {
    render: async (input) => {
      const sheet = buildNfseSheet(parseNfseXmlForDanfse(input.xml))

      return drawFiscalSheet({
        ...(options?.compress === undefined ? {} : { compress: options.compress }),
        documentTitle: `DANFSe ${sheet.barcodeValue}`,
        images: { accessKey: await barcodes.renderAccessKey(sheet.barcodeValue), qrCode: null },
        logo: input.logo ?? null,
        sheet,
      })
    },
  }
}
