/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  isPortalQuestionBulkItem,
  isPortalQuestionGroup,
  isPortalQuestionRow,
  type PortalQuestionBulkItem,
  type PortalQuestionGroup,
  type PortalQuestionPage,
  type PortalQuestionRow,
  type PortalQuestionStatus,
} from './portalQuestions.types'

export const PORTAL_QUESTIONS_PATH = '/contractor-portal/assistant-questions'

export const PORTAL_QUESTIONS_FAILURE = {
  ALREADY_HANDLED: 'already_handled',
  FAILED: 'failed',
  FORBIDDEN: 'forbidden',
  NOT_FOUND: 'not_found',
  UNAUTHENTICATED: 'unauthenticated',
} as const

export type PortalQuestionsFailure =
  (typeof PORTAL_QUESTIONS_FAILURE)[keyof typeof PORTAL_QUESTIONS_FAILURE]

export class PortalQuestionsRequestError extends Error {
  public readonly failure: PortalQuestionsFailure

  public constructor(failure: PortalQuestionsFailure) {
    super(`PORTAL_QUESTIONS_${failure.toUpperCase()}`)
    this.failure = failure
  }
}

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (request: Request, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type PortalQuestionsFilter = Readonly<{
  from: string
  search: string
  status: PortalQuestionStatus | ''
  to: string
}>

export type PortalQuestionsListQuery = PortalQuestionsFilter &
  Readonly<{ page: number; perPage: number }>

export type PortalQuestionsExport = Readonly<{
  rows: readonly PortalQuestionRow[]
  truncated: boolean
}>

export type PortalQuestionsClient = Readonly<{
  answer: (input: Readonly<{ answer: string; id: string }>) => Promise<void>
  automate: (
    input: Readonly<{ ids: readonly string[]; note: string }>,
  ) => Promise<readonly PortalQuestionBulkItem[]>
  dismiss: (ids: readonly string[]) => Promise<readonly PortalQuestionBulkItem[]>
  exportAll: (filter: PortalQuestionsFilter) => Promise<PortalQuestionsExport>
  listGroups: (query: PortalQuestionsListQuery) => Promise<PortalQuestionPage<PortalQuestionGroup>>
  listQuestions: (query: PortalQuestionsListQuery) => Promise<PortalQuestionPage<PortalQuestionRow>>
}>

function failureOfStatus(status: number): PortalQuestionsFailure {
  if (status === 401) return PORTAL_QUESTIONS_FAILURE.UNAUTHENTICATED
  if (status === 403) return PORTAL_QUESTIONS_FAILURE.FORBIDDEN
  if (status === 404) return PORTAL_QUESTIONS_FAILURE.NOT_FOUND
  if (status === 409) return PORTAL_QUESTIONS_FAILURE.ALREADY_HANDLED
  return PORTAL_QUESTIONS_FAILURE.FAILED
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
    throw new PortalQuestionsRequestError(PORTAL_QUESTIONS_FAILURE.FAILED)
  }
  if (!response.ok) throw new PortalQuestionsRequestError(failureOfStatus(response.status))
  if (response.status === 204) return {}
  const body: unknown = await response.json().catch(() => undefined)
  if (typeof body !== 'object' || body === null) {
    throw new PortalQuestionsRequestError(PORTAL_QUESTIONS_FAILURE.FAILED)
  }

  return body as Record<string, unknown>
}

function appendFilter(parameters: URLSearchParams, filter: PortalQuestionsFilter): void {
  if (filter.search.trim() !== '') parameters.set('search', filter.search.trim())
  if (filter.status !== '') parameters.set('status', filter.status)
  if (filter.from !== '') parameters.set('from', filter.from)
  if (filter.to !== '') parameters.set('to', filter.to)
}

export function buildPortalQuestionsListPath(
  input: Readonly<{ grouped: boolean; query: PortalQuestionsListQuery }>,
): string {
  const parameters = new URLSearchParams({
    page: String(input.query.page),
    perPage: String(input.query.perPage),
  })
  if (input.grouped) parameters.set('grouped', 'true')
  appendFilter(parameters, input.query)

  return `${PORTAL_QUESTIONS_PATH}?${parameters.toString()}`
}

export function buildPortalQuestionsExportPath(filter: PortalQuestionsFilter): string {
  const parameters = new URLSearchParams()
  appendFilter(parameters, filter)
  const text = parameters.toString()

  return text === '' ? `${PORTAL_QUESTIONS_PATH}/export` : `${PORTAL_QUESTIONS_PATH}/export?${text}`
}

function toPage<TItem>(
  body: Record<string, unknown>,
  isItem: (value: unknown) => value is TItem,
): PortalQuestionPage<TItem> {
  const { data, pagination } = body
  if (!Array.isArray(data) || !data.every(isItem)) {
    throw new PortalQuestionsRequestError(PORTAL_QUESTIONS_FAILURE.FAILED)
  }
  const { page, perPage, total } = isRecordLike(pagination) ? pagination : ({} as never)
  if (typeof page !== 'number' || typeof perPage !== 'number' || typeof total !== 'number') {
    throw new PortalQuestionsRequestError(PORTAL_QUESTIONS_FAILURE.FAILED)
  }

  return { items: data, page, perPage, total }
}

function isRecordLike(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function toBulkItems(body: Record<string, unknown>): readonly PortalQuestionBulkItem[] {
  const { data } = body
  if (!Array.isArray(data) || !data.every(isPortalQuestionBulkItem)) {
    throw new PortalQuestionsRequestError(PORTAL_QUESTIONS_FAILURE.FAILED)
  }

  return data
}

/** Spec 354 T4.6: a fila de perguntas do portal para a equipe (`portal-questions.answer`). */
export function createPortalQuestionsClient(
  dependencies: ClientDependencies,
): PortalQuestionsClient {
  return {
    answer: async ({ answer, id }) => {
      await request(dependencies, {
        body: { answer },
        method: 'POST',
        path: `${PORTAL_QUESTIONS_PATH}/${encodeURIComponent(id)}/answer`,
      })
    },
    automate: async ({ ids, note }) =>
      toBulkItems(
        await request(dependencies, {
          body: { ids, note },
          method: 'POST',
          path: `${PORTAL_QUESTIONS_PATH}/automations`,
        }),
      ),
    dismiss: async (ids) =>
      toBulkItems(
        await request(dependencies, {
          body: { ids },
          method: 'POST',
          path: `${PORTAL_QUESTIONS_PATH}/dismissals`,
        }),
      ),
    exportAll: async (filter) => {
      const body = await request(dependencies, {
        method: 'GET',
        path: buildPortalQuestionsExportPath(filter),
      })
      const { data, truncated } = body
      if (
        !Array.isArray(data) ||
        !data.every(isPortalQuestionRow) ||
        typeof truncated !== 'boolean'
      ) {
        throw new PortalQuestionsRequestError(PORTAL_QUESTIONS_FAILURE.FAILED)
      }

      return { rows: data, truncated }
    },
    listGroups: async (query) =>
      toPage(
        await request(dependencies, {
          method: 'GET',
          path: buildPortalQuestionsListPath({ grouped: true, query }),
        }),
        isPortalQuestionGroup,
      ),
    listQuestions: async (query) =>
      toPage(
        await request(dependencies, {
          method: 'GET',
          path: buildPortalQuestionsListPath({ grouped: false, query }),
        }),
        isPortalQuestionRow,
      ),
  }
}
