/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  isProofExportRetryItem,
  isProofExportRow,
  type ProofExportPage,
  type ProofExportRetryItem,
  type ProofExportStatus,
} from './proofExport.validation'

export const PROOF_EXPORTS_PATH = '/contractor-portal/proof-exports'

export const PROOF_EXPORT_FAILURE = {
  FAILED: 'failed',
  FORBIDDEN: 'forbidden',
  UNAUTHENTICATED: 'unauthenticated',
} as const

export type ProofExportFailure = (typeof PROOF_EXPORT_FAILURE)[keyof typeof PROOF_EXPORT_FAILURE]

export class ProofExportRequestError extends Error {
  public readonly failure: ProofExportFailure

  public constructor(failure: ProofExportFailure) {
    super(`PROOF_EXPORT_${failure.toUpperCase()}`)
    this.failure = failure
  }
}

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (request: Request, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type ProofExportListQuery = Readonly<{
  from: string
  page: number
  perPage: number
  search: string
  status: ProofExportStatus | ''
  to: string
}>

export type ProofExportClient = Readonly<{
  list: (query: ProofExportListQuery) => Promise<ProofExportPage>
  retry: (ids: readonly string[]) => Promise<readonly ProofExportRetryItem[]>
}>

function failureOfStatus(status: number): ProofExportFailure {
  if (status === 401) return PROOF_EXPORT_FAILURE.UNAUTHENTICATED
  if (status === 403) return PROOF_EXPORT_FAILURE.FORBIDDEN
  return PROOF_EXPORT_FAILURE.FAILED
}

async function request(
  dependencies: ClientDependencies,
  init: Readonly<{ body?: unknown; method: 'GET' | 'POST'; path: string }>,
): Promise<Record<string, unknown>> {
  const accessToken = await dependencies.getAccessToken()
  let response: Response
  try {
    response = await dependencies.fetch(
      new Request(`${dependencies.apiUrl}${init.path}`, {
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        cache: 'no-store',
        headers: {
          authorization: `Bearer ${accessToken}`,
          ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        method: init.method,
      }),
    )
  } catch {
    throw new ProofExportRequestError(PROOF_EXPORT_FAILURE.FAILED)
  }
  if (!response.ok) throw new ProofExportRequestError(failureOfStatus(response.status))
  const body: unknown = await response.json().catch(() => undefined)
  if (typeof body !== 'object' || body === null) {
    throw new ProofExportRequestError(PROOF_EXPORT_FAILURE.FAILED)
  }

  return body as Record<string, unknown>
}

export function buildProofExportListPath(query: ProofExportListQuery): string {
  const parameters = new URLSearchParams({
    page: String(query.page),
    perPage: String(query.perPage),
  })
  if (query.search.trim() !== '') parameters.set('search', query.search.trim())
  if (query.status !== '') parameters.set('status', query.status)
  if (query.from !== '') parameters.set('from', query.from)
  if (query.to !== '') parameters.set('to', query.to)

  return `${PROOF_EXPORTS_PATH}?${parameters.toString()}`
}

function toPage(body: Record<string, unknown>): ProofExportPage {
  const { data, pagination } = body
  if (!Array.isArray(data) || !data.every(isProofExportRow)) {
    throw new ProofExportRequestError(PROOF_EXPORT_FAILURE.FAILED)
  }
  const paging = typeof pagination === 'object' && pagination !== null ? pagination : {}
  const { page, perPage, total } = paging as Record<string, unknown>
  if (typeof page !== 'number' || typeof perPage !== 'number' || typeof total !== 'number') {
    throw new ProofExportRequestError(PROOF_EXPORT_FAILURE.FAILED)
  }

  return { page, perPage, rows: data, total }
}

/** Spec 354 T1.7: a lista dos PDFs de comprovantes do portal e o reprocesso em massa (`settings.manage`). */
export function createProofExportClient(dependencies: ClientDependencies): ProofExportClient {
  return {
    list: async (query) =>
      toPage(await request(dependencies, { method: 'GET', path: buildProofExportListPath(query) })),
    retry: async (ids) => {
      const { data } = await request(dependencies, {
        body: { ids },
        method: 'POST',
        path: `${PROOF_EXPORTS_PATH}/retries`,
      })
      if (!Array.isArray(data) || !data.every(isProofExportRetryItem)) {
        throw new ProofExportRequestError(PROOF_EXPORT_FAILURE.FAILED)
      }

      return data
    },
  }
}
