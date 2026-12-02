/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CorrectionLetterXmlReaderPort } from '../application/read-correction-letter.port.js'

type ObjectStreamGateway = {
  readonly getObjectStream: (input: {
    readonly bucket: string
    readonly key: string
  }) => Promise<ReadableStream<Uint8Array>>
}

/** Bytes, não texto: o XML baixado é o que chegou, sem passar por decodificação. */
export function createCorrectionLetterXmlReaderGateway(input: {
  readonly storage: ObjectStreamGateway
}): CorrectionLetterXmlReaderPort {
  return {
    async readXml(location) {
      const stream = await input.storage.getObjectStream({
        bucket: location.bucket,
        key: location.objectKey,
      })
      return new Uint8Array(await new Response(stream).arrayBuffer())
    },
  }
}
