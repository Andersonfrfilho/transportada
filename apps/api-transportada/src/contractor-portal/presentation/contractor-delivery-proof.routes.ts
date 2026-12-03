/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Comprovantes de entrega no portal. Como as outras rotas do portal, nenhuma recebe id interno: a
 * nota é a chave de acesso e o comprovante é a posição dele na lista da nota (1, 2, …). Os bytes
 * passam pela API porque a CSP do portal não abre o bucket para `<img>` de comprovante.
 */
import { defineRoute } from '../../http/router.service.js'
import { HTTP_ERROR, JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type {
  ContractorProofImage,
  ContractorProofImageSize,
  ContractorProofSummary,
} from '../application/contractor-delivery-proof.types.js'
import type {
  ExportContractorProofPdfFilter,
  ExportContractorProofPdfResult,
} from '../application/export-contractor-proof-pdf.use-case.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import {
  parseContractorAccessKey,
  parseContractorDeliveryFilter,
  parseContractorPeriod,
} from './contractor-delivery.routes.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const

const DELIVERY_PROOFS_PATH = '/client/me/deliveries/:accessKey/proofs'
const DELIVERY_PROOF_IMAGE_PATH = '/client/me/deliveries/:accessKey/proofs/:position'
const DELIVERY_PROOFS_PDF_PATH = '/client/me/delivery-proofs-pdf'
const PDF_CONTENT_TYPE = 'application/pdf'
const MAX_PROOF_POSITION = 1000
const POSITION_PATTERN = /^[1-9][0-9]{0,3}$/u

/** O PDF lê até 200 imagens do storage por chamada: o mesmo balde curto do PDF do painel. */
const PROOF_PDF_RATE_LIMIT = {
  maxRequests: 10,
  scope: 'contractor-proof-pdf',
  store: 'postgres',
  windowSeconds: 300,
} as const

export type ContractorDeliveryProofRoutesDependencies = {
  readonly exportProofPdf: (input: {
    readonly context: CompanyContext
    readonly filter?: ExportContractorProofPdfFilter | undefined
    readonly period: ContractorDeliveryPeriod
  }) => Promise<ExportContractorProofPdfResult>
  readonly listProofs: (input: {
    readonly accessKey: string
    readonly context: CompanyContext
  }) => Promise<readonly ContractorProofSummary[]>
  readonly readProofImage: (input: {
    readonly accessKey: string
    readonly context: CompanyContext
    readonly position: number
    readonly size: ContractorProofImageSize
  }) => Promise<ContractorProofImage>
}

export function createContractorDeliveryProofRoutes(
  dependencies: ContractorDeliveryProofRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{ readonly accessKey: string }>({
      async handle({ context, input }): Promise<Response> {
        const proofs = await dependencies.listProofs({
          accessKey: input.accessKey,
          context: context.scope,
        })
        /** Lista fechada: nada de quem recebeu, documento, motorista nem posição da foto. */
        return new Response(
          JSON.stringify({
            data: proofs.map((proof) => ({
              createdAt: proof.createdAt,
              hasThumbnail: proof.hasThumbnail,
              kind: proof.kind,
              position: proof.position,
            })),
          }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        accessKey: parseContractorAccessKey(pathParameters.accessKey ?? ''),
      }),
      pathParameterFormat: 'opaque',
      pathname: DELIVERY_PROOFS_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{
      readonly accessKey: string
      readonly position: number
      readonly size: ContractorProofImageSize
    }>({
      async handle({ context, input }): Promise<Response> {
        const image = await dependencies.readProofImage({
          accessKey: input.accessKey,
          context: context.scope,
          position: input.position,
          size: input.size,
        })
        return new Response(image.stream, {
          headers: {
            'cache-control': 'private, no-store',
            'content-disposition': 'inline',
            'content-type': image.mimeType,
            'x-content-type-options': 'nosniff',
          },
          status: 200,
        })
      },
      method: 'GET',
      parse: ({ pathParameters, request }) => ({
        accessKey: parseContractorAccessKey(pathParameters.accessKey ?? ''),
        position: parsePosition(pathParameters.position ?? ''),
        size: parseSize(new URL(request.url).searchParams.get('size')),
      }),
      pathParameterFormat: 'opaque',
      pathname: DELIVERY_PROOF_IMAGE_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{
      readonly filter: ExportContractorProofPdfFilter
      readonly period: ContractorDeliveryPeriod
    }>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.exportProofPdf({
          context: context.scope,
          filter: input.filter,
          period: input.period,
        })
        return new Response(result.stream, {
          headers: {
            'cache-control': 'no-store',
            'content-disposition': `attachment; filename="${result.filename}"`,
            'content-type': PDF_CONTENT_TYPE,
          },
          status: 200,
        })
      },
      method: 'GET',
      parse: ({ request }) => {
        const query = new URL(request.url).searchParams
        return {
          filter: parseContractorDeliveryFilter(query),
          period: parseContractorPeriod(query),
        }
      },
      pathname: DELIVERY_PROOFS_PDF_PATH,
      policy: TRACK_POLICY,
      rateLimit: PROOF_PDF_RATE_LIMIT,
    }),
  ]
}

function parsePosition(value: string): number {
  if (!POSITION_PATTERN.test(value)) throw new ApiError(HTTP_ERROR.invalidRequest)
  const position = Number(value)
  if (position > MAX_PROOF_POSITION) throw new ApiError(HTTP_ERROR.invalidRequest)
  return position
}

function parseSize(value: string | null): ContractorProofImageSize {
  if (value === null || value === 'full') return 'full'
  if (value === 'thumbnail') return 'thumbnail'
  throw new ApiError(HTTP_ERROR.invalidRequest)
}
