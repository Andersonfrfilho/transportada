/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { ApiLogger } from '../../shared/api.types.js'
import { FIELD_TRIP_TARGET_KIND } from '../../trips/application/field-trip-target.types.js'
import type { ReachableDocumentPort } from '../../trips/application/request-occurrence-upload.use-case.js'
import { safeLogWarn } from '../../logging/safe-logger.service.js'
import { NfeCorrectionLetterNotFoundError } from '../domain/nfe-correction-letter.error.js'
import type {
  CorrectionLetterSource,
  CorrectionLetterSummary,
} from '../domain/nfe-correction-letter.types.js'

import {
  buildCorrectionLetterPdfFileName,
  buildCorrectionLetterXmlFileName,
  type CorrectionLetterDocumentQuery,
  type CorrectionLetterFile,
  type CorrectionLetterPdfRendererPort,
  type CorrectionLetterSourcePort,
  type CorrectionLetterXmlReaderPort,
} from './read-correction-letter.port.js'

const CORRECTION_LETTER_UNREADABLE_MESSAGE = 'correction_letter_unreadable'

export type ReadCorrectionLetterDependencies = {
  readonly logger?: ApiLogger
  readonly reachable: ReachableDocumentPort
  readonly renderer: CorrectionLetterPdfRendererPort
  readonly source: CorrectionLetterSourcePort
  readonly xmlReader: CorrectionLetterXmlReaderPort
}

export type ReadCorrectionLetterUseCase = {
  readPdf(query: CorrectionLetterDocumentQuery): Promise<CorrectionLetterFile>
  readSummary(query: CorrectionLetterDocumentQuery): Promise<CorrectionLetterSummary>
  readXml(query: CorrectionLetterDocumentQuery): Promise<CorrectionLetterFile>
}

/**
 * A carta vigente é a de maior sequência (D1). O escritório lê pela NF-e; o motorista, pela nota da
 * viagem dele — a alcançabilidade é conferida antes, pelo chamador, e aqui só entra o id que passou.
 * XML sumido do bucket ou ilegível é 404, nunca arquivo vazio (D6); o log leva só ids.
 */
export function createReadCorrectionLetterUseCase(
  dependencies: ReadCorrectionLetterDependencies,
): ReadCorrectionLetterUseCase {
  async function requireSource(query: CorrectionLetterDocumentQuery) {
    const source =
      query.driverId === undefined
        ? await dependencies.source.findCurrentForNfeDocument(query)
        : await findForDriver({ ...query, driverId: query.driverId })
    if (source === null) throw new NfeCorrectionLetterNotFoundError()

    return source
  }

  /** Nota fora das viagens do motorista responde como nota sem carta: o 404 não revela que ela existe. */
  async function findForDriver(
    query: CorrectionLetterDocumentQuery & { readonly driverId: string },
  ): Promise<CorrectionLetterSource | null> {
    const reachable = await dependencies.reachable.findReachableDocument({
      companyId: query.companyId,
      documentId: query.documentId,
      target: { driverId: query.driverId, kind: FIELD_TRIP_TARGET_KIND.driver },
    })
    if (reachable === null) return null

    return dependencies.source.findCurrentForTripDocument(query)
  }

  async function readXmlBytes(
    query: CorrectionLetterDocumentQuery,
    source: CorrectionLetterSource,
  ): Promise<Uint8Array> {
    try {
      const bytes = await dependencies.xmlReader.readXml({
        bucket: source.bucket,
        objectKey: source.objectKey,
      })
      if (bytes.byteLength === 0) throw new NfeCorrectionLetterNotFoundError()
      return bytes
    } catch (error) {
      logUnreadable(query, source, error)
      if (error instanceof NfeCorrectionLetterNotFoundError) throw error
      throw new NfeCorrectionLetterNotFoundError()
    }
  }

  function logUnreadable(
    query: CorrectionLetterDocumentQuery,
    source: CorrectionLetterSource,
    error: unknown,
  ) {
    if (dependencies.logger === undefined) return
    safeLogWarn({
      logger: dependencies.logger,
      message: CORRECTION_LETTER_UNREADABLE_MESSAGE,
      metadata: {
        companyId: query.companyId,
        documentId: query.documentId,
        errorName: error instanceof Error ? error.name : typeof error,
        eventId: source.summary.eventId,
      },
    })
  }

  return {
    async readPdf(query) {
      const source = await requireSource(query)
      const xml = new TextDecoder().decode(await readXmlBytes(query, source))
      try {
        const pdf = await dependencies.renderer.render({ xml })
        return {
          bytes: pdf.bytes,
          fileName: buildCorrectionLetterPdfFileName({
            accessKey: source.accessKey,
            sequence: source.summary.sequence,
          }),
        }
      } catch (error) {
        logUnreadable(query, source, error)
        throw new NfeCorrectionLetterNotFoundError()
      }
    },
    async readSummary(query) {
      return (await requireSource(query)).summary
    },
    async readXml(query) {
      const source = await requireSource(query)
      return {
        bytes: await readXmlBytes(query, source),
        fileName: buildCorrectionLetterXmlFileName({
          accessKey: source.accessKey,
          sequence: source.summary.sequence,
        }),
      }
    },
  }
}
