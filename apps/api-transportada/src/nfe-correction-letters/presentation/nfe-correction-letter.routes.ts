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
import type {
  CorrectionLetterDocumentQuery as CorrectionLetterQuery,
  CorrectionLetterFile,
} from '../application/read-correction-letter.port.js'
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
type RouteScope = { readonly companyId: string; readonly membershipId: string }
type ParseInput = { readonly pathParameters: RouterPathParameters }

type Audience = {
  readonly parse: (input: ParseInput) => DocumentInput
  readonly pathname: string
  readonly policy: typeof INVOICES_READ_POLICY | typeof DRIVER_READ_POLICY
  readonly resolveQuery: (scope: RouteScope, documentId: string) => Promise<CorrectionLetterQuery>
}

const FORMATS = [
  {
    respond: async (reader: ReadCorrectionLetterUseCase, query: CorrectionLetterQuery) =>
      summaryResponse(await reader.readSummary(query)),
    suffix: '',
  },
  {
    respond: async (reader: ReadCorrectionLetterUseCase, query: CorrectionLetterQuery) =>
      xmlResponse(await reader.readXml(query)),
    suffix: XML_SUFFIX,
  },
  {
    respond: async (reader: ReadCorrectionLetterUseCase, query: CorrectionLetterQuery) =>
      pdfResponse(await reader.readPdf(query)),
    suffix: PDF_SUFFIX,
  },
] as const

export function createNfeCorrectionLetterRoutes(
  dependencies: CorrectionLetterRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  const { readCorrectionLetter } = dependencies

  const office: Audience = {
    parse: ({ pathParameters }) => ({
      documentId: parseUuidPathIdentifier(pathParameters.id ?? ''),
    }),
    pathname: OFFICE_PATH,
    policy: INVOICES_READ_POLICY,
    resolveQuery: async (scope, documentId) => ({ companyId: scope.companyId, documentId }),
  }
  const driver: Audience = {
    parse: ({ pathParameters }) => ({
      documentId: parseUuidPathIdentifier(pathParameters.documentId ?? ''),
    }),
    pathname: DRIVER_PATH,
    policy: DRIVER_READ_POLICY,
    async resolveQuery(scope, documentId) {
      const driverId = await dependencies.resolveDriverId(scope)
      if (driverId === null) throw new DriverNotRegisteredError()

      return { companyId: scope.companyId, documentId, driverId }
    },
  }

  return [office, driver].flatMap((audience) =>
    FORMATS.map((format) =>
      defineRoute<DocumentInput>({
        async handle({ context, input }): Promise<Response> {
          const query = await audience.resolveQuery(context.scope, input.documentId)
          return format.respond(readCorrectionLetter, query)
        },
        method: 'GET',
        parse: audience.parse,
        pathname: `${audience.pathname}${format.suffix}`,
        policy: audience.policy,
      }),
    ),
  )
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
