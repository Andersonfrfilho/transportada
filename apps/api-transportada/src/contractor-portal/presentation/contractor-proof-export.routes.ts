/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (ADR-0119): o PDF de comprovantes como pedido.
 *
 * - **portal** (`deliveries.track`): pede (201 novo, 200 já existente), lê os próprios pedidos, baixa por link de 5
 *   minutos e gera de novo. O `:id` é o uuid do **próprio pedido**, sempre conferido contra usuário e empresa.
 * - **escritório** (`settings.manage`): lista os pedidos da empresa e reprocessa em massa, com resumo por item.
 */
import { z } from 'zod'

import {
  ADVANCED_FILTER_MAX_JSON_LENGTH,
  parseAdvancedFilter,
  type AdvancedFilterModel,
} from '../domain/contractor-proof-advanced-filter.policy.js'
import { defineRoute } from '../../http/router.service.js'
import {
  parseBody,
  parseUuidPathIdentifier,
  readListQuery,
} from '../../http/request-parsing.service.js'
import {
  API_CLIENT_DELIVERY_PROOF_EXPORTS_PATH,
  API_CONTRACTOR_PORTAL_PROOF_EXPORTS_PATH,
  HTTP_ERROR,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import {
  CONTRACTOR_PROOF_EXPORT_BATCH_DEFAULT_SIZE,
  CONTRACTOR_PROOF_EXPORT_MAX_PROOFS,
  CONTRACTOR_PROOF_EXPORT_STATUSES,
  type ContractorProofExportStatus,
} from '../../shared/contractor-proof-export.constant.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorProofExportAdminRow } from '../application/contractor-proof-export-admin.use-case.js'
import type {
  ContractorProofExportRetryItem,
  ContractorProofExportView,
} from '../application/contractor-proof-export.types.js'
import type {
  ContractorProofExportPreview,
  PreviewContractorProofExportParams,
} from '../application/preview-contractor-proof-export.use-case.js'
import {
  CONTRACTOR_PROOF_EXPORT_ARCHIVE_CONTENT_TYPE,
  CONTRACTOR_PROOF_EXPORT_ARCHIVE_MAX_FILES,
  type ContractorProofExportArchive,
} from '../application/read-contractor-proof-export-archive.use-case.js'
import type { ContractorProofExportLink } from '../application/read-contractor-proof-export-link.use-case.js'
import type {
  RequestContractorProofExportParams,
  RequestContractorProofExportResult,
} from '../application/request-contractor-proof-export.use-case.js'
import {
  parseContractorDeliveryFilter,
  parseContractorPeriod,
} from './contractor-delivery.routes.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
const MANAGE_POLICY = { permission: 'settings.manage', scope: 'company' } as const

const EXPORT_LINK_PATH = `${API_CLIENT_DELIVERY_PROOF_EXPORTS_PATH}/:id/link`
const EXPORT_ARCHIVE_PATH = `${API_CLIENT_DELIVERY_PROOF_EXPORTS_PATH}/archive`
const EXPORT_PREVIEW_PATH = `${API_CLIENT_DELIVERY_PROOF_EXPORTS_PATH}/preview`
const EXPORT_RETRY_PATH = `${API_CLIENT_DELIVERY_PROOF_EXPORTS_PATH}/:id/retry`
const ADMIN_RETRIES_PATH = `${API_CONTRACTOR_PORTAL_PROOF_EXPORTS_PATH}/retries`

const MAX_RETRY_IDS = 100
const MAX_BATCH_INDEX = 5000
export const MAX_PER_PAGE = 100
export const DEFAULT_PER_PAGE = 20
const MAX_SEARCH_LENGTH = 100
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u
export const DAY_MS = 24 * 60 * 60 * 1000

/** Cada pedido enfileira trabalho e lê o storage: o mesmo balde curto da rota síncrona que ele substitui. */
const PROOF_EXPORT_RATE_LIMIT = {
  maxRequests: 10,
  scope: 'contractor-proof-export',
  store: 'postgres',
  windowSeconds: 300,
} as const

/** A prévia varre até 5000 notas: balde próprio, mais largo que o do pedido (cada troca de tamanho de lote refaz a conta). */
const PROOF_EXPORT_PREVIEW_RATE_LIMIT = {
  maxRequests: 30,
  scope: 'contractor-proof-export-preview',
  store: 'postgres',
  windowSeconds: 300,
} as const

/** O ZIP lê vários PDFs do storage de uma vez: balde próprio e curto. */
const PROOF_EXPORT_ARCHIVE_RATE_LIMIT = {
  maxRequests: 10,
  scope: 'contractor-proof-export-archive',
  store: 'postgres',
  windowSeconds: 300,
} as const

/** O reprocesso em massa cria até 100 pedidos de uma vez: balde próprio e curto. */
const PROOF_EXPORT_ADMIN_RETRY_RATE_LIMIT = {
  maxRequests: 10,
  scope: 'contractor-proof-export-admin',
  store: 'postgres',
  windowSeconds: 300,
} as const

const ADMIN_QUERY_KEYS: ReadonlySet<string> = new Set([
  'from',
  'page',
  'perPage',
  'search',
  'status',
  'to',
])

const archiveSchema = z
  .object({ ids: z.array(z.uuid()).min(1).max(CONTRACTOR_PROOF_EXPORT_ARCHIVE_MAX_FILES) })
  .strict()

const retriesSchema = z.object({ ids: z.array(z.uuid()).min(1).max(MAX_RETRY_IDS) }).strict()

export type ContractorProofExportRoutesDependencies = {
  readonly archive: (input: {
    readonly context: CompanyContext
    readonly exportIds: readonly string[]
  }) => Promise<ContractorProofExportArchive>
  readonly link: (input: {
    readonly context: CompanyContext
    readonly exportId: string
  }) => Promise<ContractorProofExportLink>
  readonly list: (input: {
    readonly context: CompanyContext
  }) => Promise<readonly ContractorProofExportView[]>
  readonly preview: (
    input: PreviewContractorProofExportParams,
  ) => Promise<ContractorProofExportPreview>
  readonly request: (
    input: RequestContractorProofExportParams,
  ) => Promise<RequestContractorProofExportResult>
  readonly retry: (input: {
    readonly context: CompanyContext
    readonly correlationId: string
    readonly exportId: string
  }) => Promise<RequestContractorProofExportResult>
}

export type ContractorProofExportAdminRoutesDependencies = {
  readonly list: (input: {
    readonly context: CompanyContext
    readonly from: Date | undefined
    readonly page: number
    readonly perPage: number
    readonly search: string | undefined
    readonly status: ContractorProofExportStatus | undefined
    readonly until: Date | undefined
  }) => Promise<{ readonly rows: readonly ContractorProofExportAdminRow[]; readonly total: number }>
  readonly retryMany: (input: {
    readonly context: CompanyContext
    readonly correlationId: string
    readonly ids: readonly string[]
  }) => Promise<readonly ContractorProofExportRetryItem[]>
}

export function createContractorProofExportRoutes(
  dependencies: ContractorProofExportRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<Omit<PreviewContractorProofExportParams, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const data = await dependencies.preview({ ...input, context: context.scope })
        return json({ data }, 200)
      },
      method: 'GET',
      parse: ({ request }) => {
        const query = new URL(request.url).searchParams
        return {
          batchSize: parseBatchSize(query.get('batchSize')),
          filter: {
            ...parseContractorDeliveryFilter(query),
            ...parseNumberRange(query),
            ...parseAdvanced(query),
          },
          period: parseContractorPeriod(query),
        }
      },
      pathname: EXPORT_PREVIEW_PATH,
      policy: TRACK_POLICY,
      rateLimit: PROOF_EXPORT_PREVIEW_RATE_LIMIT,
    }),
    defineRoute<Omit<RequestContractorProofExportParams, 'context'>>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.request({ ...input, context: context.scope })
        return json({ data: result.view }, result.created ? 201 : 200)
      },
      method: 'POST',
      parse: ({ correlationId, request }) => {
        const query = new URL(request.url).searchParams
        return {
          batch: parseBatch(query),
          correlationId,
          filter: {
            ...parseContractorDeliveryFilter(query),
            ...parseNumberRange(query),
            ...parseAdvanced(query),
          },
          period: parseContractorPeriod(query),
        }
      },
      pathname: API_CLIENT_DELIVERY_PROOF_EXPORTS_PATH,
      policy: TRACK_POLICY,
      rateLimit: PROOF_EXPORT_RATE_LIMIT,
    }),
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        return json({ data: await dependencies.list({ context: context.scope }) }, 200)
      },
      method: 'GET',
      parse: () => ({}),
      pathname: API_CLIENT_DELIVERY_PROOF_EXPORTS_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{ readonly exportIds: readonly string[] }>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.archive({
          context: context.scope,
          exportIds: input.exportIds,
        })
        return new Response(result.stream, {
          headers: {
            'cache-control': 'no-store',
            'content-disposition': `attachment; filename="${result.fileName}"`,
            'content-type': CONTRACTOR_PROOF_EXPORT_ARCHIVE_CONTENT_TYPE,
          },
          status: 200,
        })
      },
      method: 'POST',
      async parse({ request }) {
        const body = await parseBody(archiveSchema, request)
        return { exportIds: [...new Set(body.ids)] }
      },
      pathname: EXPORT_ARCHIVE_PATH,
      policy: TRACK_POLICY,
      rateLimit: PROOF_EXPORT_ARCHIVE_RATE_LIMIT,
    }),
    defineRoute<{ readonly exportId: string }>({
      async handle({ context, input }): Promise<Response> {
        const link = await dependencies.link({ context: context.scope, exportId: input.exportId })
        return json({ data: link }, 200)
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        exportId: parseUuidPathIdentifier(pathParameters.id ?? ''),
      }),
      pathname: EXPORT_LINK_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{ readonly correlationId: string; readonly exportId: string }>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.retry({ ...input, context: context.scope })
        return json({ data: result.view }, result.created ? 201 : 200)
      },
      method: 'POST',
      parse: ({ correlationId, pathParameters }) => ({
        correlationId,
        exportId: parseUuidPathIdentifier(pathParameters.id ?? ''),
      }),
      pathname: EXPORT_RETRY_PATH,
      policy: TRACK_POLICY,
      rateLimit: PROOF_EXPORT_RATE_LIMIT,
    }),
  ]
}

export function createContractorProofExportAdminRoutes(
  dependencies: ContractorProofExportAdminRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{
      readonly from: Date | undefined
      readonly page: number
      readonly perPage: number
      readonly search: string | undefined
      readonly status: ContractorProofExportStatus | undefined
      readonly until: Date | undefined
    }>({
      async handle({ context, input }): Promise<Response> {
        const { rows, total } = await dependencies.list({ ...input, context: context.scope })
        return json(
          { data: rows, pagination: { page: input.page, perPage: input.perPage, total } },
          200,
        )
      },
      method: 'GET',
      parse: ({ request }) =>
        parseAdminQuery(readListQuery(new URL(request.url), ADMIN_QUERY_KEYS)),
      pathname: API_CONTRACTOR_PORTAL_PROOF_EXPORTS_PATH,
      policy: MANAGE_POLICY,
    }),
    defineRoute<{ readonly correlationId: string; readonly ids: readonly string[] }>({
      async handle({ context, input }): Promise<Response> {
        const items = await dependencies.retryMany({ ...input, context: context.scope })
        return json({ data: items }, 200)
      },
      method: 'POST',
      async parse({ correlationId, request }) {
        const body = await parseBody(retriesSchema, request)
        return { correlationId, ids: [...new Set(body.ids)] }
      },
      pathname: ADMIN_RETRIES_PATH,
      policy: MANAGE_POLICY,
      rateLimit: PROOF_EXPORT_ADMIN_RETRY_RATE_LIMIT,
    }),
  ]
}

/** `batchSize` de 1 ao teto do PDF; ausente, o teto. */
function parseBatchSize(value: string | null): number | undefined {
  if (value === null) return undefined
  return parseBoundedInteger(
    value,
    CONTRACTOR_PROOF_EXPORT_BATCH_DEFAULT_SIZE,
    CONTRACTOR_PROOF_EXPORT_MAX_PROOFS,
  )
}

/** `batch` (1, 2, …) pede a fatia daquele número; sem `batch` o pedido é o do filtro inteiro (e `batchSize` sozinho é erro). */
function parseBatch(
  query: URLSearchParams,
): { readonly index: number; readonly size: number } | undefined {
  const rawIndex = query.get('batch')
  if (rawIndex === null) {
    if (query.get('batchSize') !== null) throw new ApiError(HTTP_ERROR.invalidRequest)
    return undefined
  }
  return {
    index: parseBoundedInteger(rawIndex, 1, MAX_BATCH_INDEX),
    size: parseBatchSize(query.get('batchSize')) ?? CONTRACTOR_PROOF_EXPORT_BATCH_DEFAULT_SIZE,
  }
}

function parseAdminQuery(query: URLSearchParams): {
  readonly from: Date | undefined
  readonly page: number
  readonly perPage: number
  readonly search: string | undefined
  readonly status: ContractorProofExportStatus | undefined
  readonly until: Date | undefined
} {
  const status = query.get('status')
  if (status !== null && !isStatus(status)) throw new ApiError(HTTP_ERROR.invalidRequest)
  const from = parseDay(query.get('from'))
  const lastDay = parseDay(query.get('to'))
  return {
    from,
    page: parseBoundedInteger(query.get('page'), 1, Number.MAX_SAFE_INTEGER),
    perPage: parseBoundedInteger(query.get('perPage'), DEFAULT_PER_PAGE, MAX_PER_PAGE),
    search: parseSearch(query.get('search')),
    status: status ?? undefined,
    until: lastDay === undefined ? undefined : new Date(lastDay.getTime() + DAY_MS),
  }
}

/** `numberFrom`/`numberTo`: número da NF-e inteiro e positivo; a faixa invertida é pedido inválido. */
export function parseNumberRange(query: URLSearchParams): {
  readonly numberFrom?: number
  readonly numberTo?: number
} {
  const read = (name: string): number | undefined => {
    const value = query.get(name)
    if (value === null || value.trim() === '') return undefined
    if (!/^[1-9][0-9]{0,8}$/u.test(value.trim())) throw new ApiError(HTTP_ERROR.invalidRequest)
    return Number(value.trim())
  }
  const numberFrom = read('numberFrom')
  const numberTo = read('numberTo')
  if (numberFrom !== undefined && numberTo !== undefined && numberFrom > numberTo) {
    throw new ApiError(HTTP_ERROR.invalidRequest)
  }
  return {
    ...(numberFrom === undefined ? {} : { numberFrom }),
    ...(numberTo === undefined ? {} : { numberTo }),
  }
}

/** `advanced`: o modelo de grupos E/OU em JSON; texto que não é JSON, estoura o limite ou foge da lista é 400. */
export function parseAdvanced(query: URLSearchParams): { readonly advanced?: AdvancedFilterModel } {
  const raw = query.get('advanced')
  if (raw === null || raw.trim() === '') return {}
  if (raw.length > ADVANCED_FILTER_MAX_JSON_LENGTH) throw new ApiError(HTTP_ERROR.invalidRequest)
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    throw new ApiError(HTTP_ERROR.invalidRequest)
  }
  const advanced = parseAdvancedFilter(json)
  if (advanced === null) throw new ApiError(HTTP_ERROR.invalidRequest)
  return { advanced }
}

export function parseSearch(value: string | null): string | undefined {
  const trimmed = value?.trim() ?? ''
  if (trimmed === '') return undefined
  if (trimmed.length > MAX_SEARCH_LENGTH) throw new ApiError(HTTP_ERROR.invalidRequest)
  return trimmed
}

function isStatus(value: string): value is ContractorProofExportStatus {
  return (CONTRACTOR_PROOF_EXPORT_STATUSES as readonly string[]).includes(value)
}

/** O dia da equipe é o de Brasília, como o do portal. */
export function parseDay(value: string | null): Date | undefined {
  if (value === null) return undefined
  const parsed = new Date(`${value}T00:00:00.000-03:00`)
  if (!DATE_PATTERN.test(value) || Number.isNaN(parsed.getTime())) {
    throw new ApiError(HTTP_ERROR.invalidRequest)
  }
  return parsed
}

export function parseBoundedInteger(value: string | null, fallback: number, max: number): number {
  if (value === null) return fallback
  if (!/^[1-9][0-9]{0,9}$/u.test(value)) throw new ApiError(HTTP_ERROR.invalidRequest)
  const parsed = Number(value)
  if (parsed > max) throw new ApiError(HTTP_ERROR.invalidRequest)
  return parsed
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status,
  })
}
