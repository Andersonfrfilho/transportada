/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { createHash } from 'node:crypto'

import type { NfseGeneratedPdfPort } from '../application/nfse-invoice.port.js'

import type { DanfsePdfGateway } from './danfse-pdf.gateway.js'

const GENERATED_SUFFIX = '.danfse.pdf'

type Location = { readonly bucket: string; readonly key: string }

type ObjectStorage = {
  readonly getObjectStream: (location: Location) => Promise<ReadableStream<Uint8Array>>
  readonly storeObject: (input: {
    readonly body: Uint8Array
    readonly bucket: string
    readonly contentLength: number
    readonly contentType: string
    readonly key: string
    readonly sha256: string
  }) => Promise<unknown>
}

/**
 * O PDF gerado mora ao lado do XML que o originou, em chave derivada dele: a empresa vem da própria chave
 * do XML, que já é dela, e nenhum identificador do pedido entra no caminho. Não vira `pdf_object_id`: o
 * PDF oficial, se o ADN voltar a servir, continua sendo o que o banco registra.
 */
export function createNfseGeneratedPdfGateway(input: {
  readonly renderer: DanfsePdfGateway
  readonly storage: ObjectStorage
}): NfseGeneratedPdfPort {
  return {
    async generate({ xmlLocation }) {
      const xml = new TextDecoder().decode(
        await readAll(await input.storage.getObjectStream(xmlLocation)),
      )
      const document = await input.renderer.render({ xml })
      const target = { bucket: xmlLocation.bucket, key: `${xmlLocation.key}${GENERATED_SUFFIX}` }
      await input.storage.storeObject({
        ...target,
        body: document.bytes,
        contentLength: document.bytes.byteLength,
        contentType: 'application/pdf',
        sha256: createHash('sha256').update(document.bytes).digest('hex'),
      })
      return target
    },
  }
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
