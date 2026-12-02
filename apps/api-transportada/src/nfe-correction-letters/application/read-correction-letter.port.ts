/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CorrectionLetterSource } from '../domain/nfe-correction-letter.types.js'

/**
 * `driverId` ausente é a leitura do escritório (`documentId` é a NF-e, já autorizada por
 * `invoices.read`); presente é a do motorista (`documentId` é a nota da viagem dele, `trip_documents`).
 */
export type CorrectionLetterDocumentQuery = {
  readonly companyId: string
  readonly documentId: string
  readonly driverId?: string
}

export type CorrectionLetterSourcePort = {
  findCurrentForNfeDocument(
    query: CorrectionLetterDocumentQuery,
  ): Promise<CorrectionLetterSource | null>
  findCurrentForTripDocument(
    query: CorrectionLetterDocumentQuery,
  ): Promise<CorrectionLetterSource | null>
}

export type CorrectionLetterXmlReaderPort = {
  readXml(location: { readonly bucket: string; readonly objectKey: string }): Promise<Uint8Array>
}

export type CorrectionLetterPdfRendererPort = {
  render(input: { readonly xml: string }): Promise<{ readonly bytes: Uint8Array }>
}

export type CorrectionLetterFile = {
  readonly bytes: Uint8Array
  readonly fileName: string
}

export function buildCorrectionLetterXmlFileName(input: {
  readonly accessKey: string
  readonly sequence: number
}): string {
  return `cce-${input.accessKey}-${input.sequence}.xml`
}

export function buildCorrectionLetterPdfFileName(input: {
  readonly accessKey: string
  readonly sequence: number
}): string {
  return `cce-${input.accessKey}-${input.sequence}.pdf`
}
