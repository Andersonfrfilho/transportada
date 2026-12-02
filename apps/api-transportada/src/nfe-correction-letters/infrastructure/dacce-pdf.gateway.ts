/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import {
  createDacteBarcodeGateway,
  type DacteBarcodeGateway,
} from '../../cte-issuance/infrastructure/dacte-barcode.gateway.js'
import { drawFiscalSheet } from '../../shared/fiscal-sheet.gateway.js'
import { buildDacceSheet } from '../domain/dacce-layout.policy.js'

import { parseCorrectionLetterXml } from './nfe-correction-letter-xml.mapper.js'

export type DaccePdfDocument = { readonly bytes: Buffer; readonly pageCount: number }

export type DaccePdfGateway = {
  readonly render: (input: { readonly xml: string }) => Promise<DaccePdfDocument>
}

export type CreateDaccePdfGatewayOptions = {
  readonly barcodes?: DacteBarcodeGateway
  readonly compress?: boolean
}

/** Sem logo e sem QR Code: o evento é do emitente da NF-e, não da transportadora, e o layout não publica um. */
export function createDaccePdfGateway(options?: CreateDaccePdfGatewayOptions): DaccePdfGateway {
  const barcodes = options?.barcodes ?? createDacteBarcodeGateway()
  return {
    render: async (input) => {
      const sheet = buildDacceSheet(parseCorrectionLetterXml(input.xml))

      return drawFiscalSheet({
        ...(options?.compress === undefined ? {} : { compress: options.compress }),
        documentTitle: `DACCE ${sheet.barcodeValue}`,
        images: { accessKey: await barcodes.renderAccessKey(sheet.barcodeValue), qrCode: null },
        logo: null,
        sheet,
      })
    },
  }
}
