/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { buildDaccePdf, CorrectionLetterXmlError } from '@adatechnology/fiscal-provider'

import { NfeCorrectionLetterXmlInvalidError } from '../domain/nfe-correction-letter.error.js'

export type DaccePdfDocument = { readonly bytes: Buffer; readonly pageCount: number }

export type DaccePdfGateway = {
  readonly render: (input: { readonly xml: string }) => Promise<DaccePdfDocument>
}

export type CreateDaccePdfGatewayOptions = {
  readonly compress?: boolean
}

const DETAIL_SEPARATOR = ': '

export function createDaccePdfGateway(options?: CreateDaccePdfGatewayOptions): DaccePdfGateway {
  return {
    render: async (input) => {
      try {
        const { bytes, pageCount } = await buildDaccePdf({
          xml: input.xml,
          ...(options?.compress === undefined ? {} : { compress: options.compress }),
        })
        return { bytes, pageCount }
      } catch (error) {
        if (!(error instanceof CorrectionLetterXmlError)) throw error
        const separatorIndex = error.message.indexOf(DETAIL_SEPARATOR)
        throw new NfeCorrectionLetterXmlInvalidError(
          error.message.slice(separatorIndex + DETAIL_SEPARATOR.length),
        )
      }
    },
  }
}
