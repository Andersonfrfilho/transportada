/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { createHash } from 'node:crypto'

import {
  OBJECT_STORAGE_ERROR_CODES,
  ObjectStorageError,
} from '@adatechnology/object-storage-provider'

import type { NfseGeneratedPdfPort } from '../application/nfse-invoice.port.js'

import type { CompanyLogoRepositoryPort } from '../../companies/application/company-logo.port.js'
import { NfseDanfseXmlInvalidError } from '../domain/nfse-export.error.js'

/** O desenho do PDF mora no SDK fiscal; aqui só entram o XML autorizado e o logo da empresa. */
export type NfseDanfseRenderer = (input: {
  readonly logo: Buffer | null
  readonly notice: string
  readonly xml: string
}) => Promise<{ readonly bytes: Buffer }>

export const NFSE_GENERATED_PDF_NOTICE =
  'PDF gerado pelo sistema a partir do XML autorizado pelo Sistema Nacional da NFS-e.'

/** O SDK recusa o XML com esta mensagem; o prefixo é o contrato, o nome da classe não atravessa bundle. */
const SDK_INVALID_XML_PREFIX = 'NFSE_DANFSE_XML_INVALID: '
/** Sobe junto com o desenho: PDF de layout antigo fica onde está, e o novo ganha chave própria. */
const LAYOUT_REVISION = 'v2'
const GENERATED_SUFFIX = '.danfse'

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
  readonly logos: CompanyLogoRepositoryPort
  readonly renderer: NfseDanfseRenderer
  readonly storage: ObjectStorage
}): NfseGeneratedPdfPort {
  return {
    async generate({ companyId, xmlLocation }) {
      const xml = new TextDecoder().decode(
        await readAll(await input.storage.getObjectStream(xmlLocation)),
      )
      const logo = await input.logos.find({ companyId })
      const document = await input
        .renderer({ logo: logo?.bytes ?? null, notice: NFSE_GENERATED_PDF_NOTICE, xml })
        .catch((error: unknown) => {
          // Só o motivo estrutural sai: conteúdo de XML fiscal nunca vai na resposta.
          if (error instanceof Error && error.message.startsWith(SDK_INVALID_XML_PREFIX)) {
            throw new NfseDanfseXmlInvalidError(error.message.slice(SDK_INVALID_XML_PREFIX.length))
          }
          throw error
        })
      /**
       * O armazenamento é create-only e o PDF não é byte a byte reproduzível (carrega a data de criação). A chave
       * leva, por isso, o hash do que o desenha (XML, logo, aviso, revisão do layout): mesmo insumo, mesma chave,
       * e um segundo download encontra o PDF pronto em vez de colidir; logo ou layout novo gera outro arquivo.
       */
      const inputHash = createHash('sha256')
        .update(LAYOUT_REVISION)
        .update(xml)
        .update(logo?.bytes ?? '')
        .update(NFSE_GENERATED_PDF_NOTICE)
        .digest('hex')
        .slice(0, 16)
      const target = {
        bucket: xmlLocation.bucket,
        key: `${xmlLocation.key}${GENERATED_SUFFIX}-${inputHash}.pdf`,
      }
      try {
        await input.storage.storeObject({
          ...target,
          body: document.bytes,
          contentLength: document.bytes.byteLength,
          contentType: 'application/pdf',
          sha256: createHash('sha256').update(document.bytes).digest('hex'),
        })
      } catch (error) {
        const alreadyThere =
          error instanceof ObjectStorageError &&
          error.code === OBJECT_STORAGE_ERROR_CODES.objectConflict
        if (!alreadyThere) throw error
      }
      return target
    },
  }
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
