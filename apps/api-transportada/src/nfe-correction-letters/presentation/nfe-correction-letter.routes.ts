/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { defineRoute, type RouterPathParameters } from '../../http/router.service.js'
import { parseUuidPathIdentifier } from '../../http/request-parsing.service.js'
import {
  API_ME_CURRENT_TRIP_PATH,
  API_NFE_DOCUMENTS_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import { DriverNotRegisteredError } from '../../trips/domain/trip.error.js'
import type { ReadCorrectionLetterUseCase } from '../application/read-correction-letter.use-case.js'
import type { CorrectionLetterFile } from '../application/read-correction-letter.port.js'
import {
  CORRECTION_LETTER_PDF_CONTENT_TYPE,
  CORRECTION_LETTER_XML_CONTENT_TYPE,
} from '../domain/nfe-correction-letter.constant.js'
import type { CorrectionLetterSummary } from '../domain/nfe-correction-letter.types.js'

const OFFICE_PATH = `${API_NFE_DOCUMENTS_PATH}/:id/correction-letter`
/** Sem id de viagem no caminho (ADR-0045 §2): a nota é resolvida pela viagem ativa do motorista. */
const DRIVER_PATH = `${API_ME_CURRENT_TRIP_PATH}/documents/:documentId/correction-letter`
const XML_SUFFIX = '/xml'
const PDF_SUFFIX = '/pdf'

const INVOICES_READ_POLICY = { permission: 'invoices.read', scope: 'company' } as const
const DRIVER_READ_POLICY = { permission: 'trip.read', scope: 'company' } as const

type CorrectionLetterRoutesDependencies = {
  readonly readCorrectionLetter: ReadCorrectionLetterUseCase
  /** `null` quando a conta autenticada não está ligada a nenhum cadastro de motorista. */
  readonly resolveDriverId: (input: {
    readonly companyId: string
    readonly membershipId: string
  }) => Promise<string | null>
}

type DocumentInput = { readonly documentId: string }

export function createNfeCorrectionLetterRoutes(
  dependencies: CorrectionLetterRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  const { readCorrectionLetter } = dependencies

  async function resolveDriver(context: {
    readonly companyId: string
    readonly membershipId: string
  }): Promise<string> {
    const driverId = await dependencies.resolveDriverId(context)
    if (driverId === null) throw new DriverNotRegisteredError()

    return driverId
  }

  const parseOffice = ({
    pathParameters,
  }: {
    readonly pathParameters: RouterPathParameters
  }): DocumentInput => ({ documentId: parseUuidPathIdentifier(pathParameters.id ?? '') })
  const parseDriver = ({
    pathParameters,
  }: {
    readonly pathParameters: RouterPathParameters
  }): DocumentInput => ({ documentId: parseUuidPathIdentifier(pathParameters.documentId ?? '') })

  return [
    defineRoute<DocumentInput>({
      async handle({ context, input }): Promise<Response> {
        const summary = await readCorrectionLetter.readSummary({
          companyId: context.scope.companyId,
          documentId: input.documentId,
        })
        return summaryResponse(summary)
      },
      method: 'GET',
      parse: parseOffice,
      pathname: OFFICE_PATH,
      policy: INVOICES_READ_POLICY,
    }),
    defineRoute<DocumentInput>({
      async handle({ context, input }): Promise<Response> {
        return xmlResponse(
          await readCorrectionLetter.readXml({
            companyId: context.scope.companyId,
            documentId: input.documentId,
          }),
        )
      },
      method: 'GET',
      parse: parseOffice,
      pathname: `${OFFICE_PATH}${XML_SUFFIX}`,
      policy: INVOICES_READ_POLICY,
    }),
    defineRoute<DocumentInput>({
      async handle({ context, input }): Promise<Response> {
        return pdfResponse(
          await readCorrectionLetter.readPdf({
            companyId: context.scope.companyId,
            documentId: input.documentId,
          }),
        )
      },
      method: 'GET',
      parse: parseOffice,
      pathname: `${OFFICE_PATH}${PDF_SUFFIX}`,
      policy: INVOICES_READ_POLICY,
    }),
    defineRoute<DocumentInput>({
      async handle({ context, input }): Promise<Response> {
        const driverId = await resolveDriver(context.scope)
        return summaryResponse(
          await readCorrectionLetter.readSummary({
            companyId: context.scope.companyId,
            documentId: input.documentId,
            driverId,
          }),
        )
      },
      method: 'GET',
      parse: parseDriver,
      pathname: DRIVER_PATH,
      policy: DRIVER_READ_POLICY,
    }),
    defineRoute<DocumentInput>({
      async handle({ context, input }): Promise<Response> {
        const driverId = await resolveDriver(context.scope)
        return xmlResponse(
          await readCorrectionLetter.readXml({
            companyId: context.scope.companyId,
            documentId: input.documentId,
            driverId,
          }),
        )
      },
      method: 'GET',
      parse: parseDriver,
      pathname: `${DRIVER_PATH}${XML_SUFFIX}`,
      policy: DRIVER_READ_POLICY,
    }),
    defineRoute<DocumentInput>({
      async handle({ context, input }): Promise<Response> {
        const driverId = await resolveDriver(context.scope)
        return pdfResponse(
          await readCorrectionLetter.readPdf({
            companyId: context.scope.companyId,
            documentId: input.documentId,
            driverId,
          }),
        )
      },
      method: 'GET',
      parse: parseDriver,
      pathname: `${DRIVER_PATH}${PDF_SUFFIX}`,
      policy: DRIVER_READ_POLICY,
    }),
  ]
}

/** Nunca `xml_object_id`, bucket ou chave de storage — só o que o diálogo e o app mostram. */
function summaryResponse(summary: CorrectionLetterSummary): Response {
  return new Response(
    JSON.stringify({
      data: {
        correctionText: summary.correctionText,
        occurredAt: summary.occurredAt,
        protocol: summary.protocol,
        registeredAt: summary.registeredAt,
        sequence: summary.sequence,
      },
    }),
    { headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE }, status: 200 },
  )
}

function xmlResponse(file: CorrectionLetterFile): Response {
  return fileResponse({
    contentType: CORRECTION_LETTER_XML_CONTENT_TYPE,
    disposition: 'attachment',
    file,
  })
}

function pdfResponse(file: CorrectionLetterFile): Response {
  return fileResponse({
    contentType: CORRECTION_LETTER_PDF_CONTENT_TYPE,
    disposition: 'inline',
    file,
  })
}

function fileResponse(input: {
  readonly contentType: string
  readonly disposition: 'attachment' | 'inline'
  readonly file: CorrectionLetterFile
}): Response {
  return new Response(input.file.bytes, {
    headers: {
      'cache-control': 'no-store',
      'content-disposition': `${input.disposition}; filename="${input.file.fileName}"`,
      'content-type': input.contentType,
      'x-content-type-options': 'nosniff',
    },
    status: 200,
  })
}
