/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 A5–A7: a fila de perguntas do portal para a equipe (`portal-questions.answer`, só o `company-admin` e
 * grupos que o recebam). Texto de pergunta e de resposta sai só no corpo da resposta, nunca em log nem auditoria.
 *
 * - `GET /contractor-portal/assistant-questions` lista (paginada, total, busca, filtros) ou, com `grouped=true`,
 *   agrupa por assinatura; `GET .../export` devolve "todos do filtro" até o teto.
 * - `POST .../:id/answer` responde (409 se outra pessoa já tratou); `POST .../automations` e `.../dismissals`
 *   tratam em massa com resumo por item.
 */
import { z } from 'zod'

import { defineRoute } from '../../http/router.service.js'
import {
  parseBody,
  parseUuidPathIdentifier,
  readListQuery,
} from '../../http/request-parsing.service.js'
import {
  API_CONTRACTOR_PORTAL_ASSISTANT_QUESTIONS_PATH,
  HTTP_ERROR,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import {
  CONTRACTOR_ASSISTANT_ANSWER_MAX_LENGTH,
  CONTRACTOR_ASSISTANT_QUESTION_STATUSES,
  type ContractorAssistantQuestionStatus,
} from '../../shared/contractor-assistant-question.constant.js'
import type {
  createAnswerContractorAssistantQuestionUseCase,
  createCloseContractorAssistantQuestionsUseCase,
  createListContractorAssistantQuestionsForCompanyUseCase,
  ContractorAssistantQuestionAdminFilterInput,
} from '../application/assistant/contractor-assistant-question-admin.use-case.js'
import {
  DAY_MS,
  DEFAULT_PER_PAGE,
  MAX_PER_PAGE,
  parseBoundedInteger,
  parseDay,
  parseSearch,
} from './contractor-proof-export.routes.js'

const ANSWER_POLICY = { permission: 'portal-questions.answer', scope: 'company' } as const
const BASE_PATH = API_CONTRACTOR_PORTAL_ASSISTANT_QUESTIONS_PATH
const EXPORT_PATH = `${BASE_PATH}/export`
const ANSWER_PATH = `${BASE_PATH}/:id/answer`
const AUTOMATIONS_PATH = `${BASE_PATH}/automations`
const DISMISSALS_PATH = `${BASE_PATH}/dismissals`

const MAX_BULK_IDS = 100
const MAX_NOTE_LENGTH = 500

const QUERY_KEYS: ReadonlySet<string> = new Set([
  'from',
  'grouped',
  'page',
  'perPage',
  'search',
  'status',
  'to',
])
const EXPORT_QUERY_KEYS: ReadonlySet<string> = new Set(['from', 'search', 'status', 'to'])

const answerSchema = z
  .object({ answer: z.string().trim().min(1).max(CONTRACTOR_ASSISTANT_ANSWER_MAX_LENGTH) })
  .strict()
const idsSchema = z.array(z.uuid()).min(1).max(MAX_BULK_IDS)
const dismissalsSchema = z.object({ ids: idsSchema }).strict()
const automationsSchema = z
  .object({ ids: idsSchema, note: z.string().trim().min(1).max(MAX_NOTE_LENGTH) })
  .strict()

export type ContractorAssistantQuestionAdminRoutesDependencies = {
  readonly answer: ReturnType<typeof createAnswerContractorAssistantQuestionUseCase>
  readonly close: ReturnType<typeof createCloseContractorAssistantQuestionsUseCase>
  readonly list: ReturnType<typeof createListContractorAssistantQuestionsForCompanyUseCase>
}

type ListInput = {
  readonly filter: ContractorAssistantQuestionAdminFilterInput
  readonly grouped: boolean
  readonly page: number
  readonly perPage: number
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status,
  })
}

function isStatus(value: string): value is ContractorAssistantQuestionStatus {
  return (CONTRACTOR_ASSISTANT_QUESTION_STATUSES as readonly string[]).includes(value)
}

function parseFilter(query: URLSearchParams): ContractorAssistantQuestionAdminFilterInput {
  const status = query.get('status')
  if (status !== null && !isStatus(status)) throw new ApiError(HTTP_ERROR.invalidRequest)
  const lastDay = parseDay(query.get('to'))
  return {
    from: parseDay(query.get('from')),
    search: parseSearch(query.get('search')),
    status: status ?? undefined,
    until: lastDay === undefined ? undefined : new Date(lastDay.getTime() + DAY_MS),
  }
}

function parseGrouped(value: string | null): boolean {
  if (value === null || value === 'false') return false
  if (value === 'true') return true
  throw new ApiError(HTTP_ERROR.invalidRequest)
}

export function createContractorAssistantQuestionAdminRoutes(
  dependencies: ContractorAssistantQuestionAdminRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<ListInput>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.list.list({ ...input, context: context.scope })
        const pagination = { page: input.page, perPage: input.perPage, total: result.total }
        if ('groups' in result) return json({ data: result.groups, pagination }, 200)
        return json({ data: result.rows, pagination }, 200)
      },
      method: 'GET',
      parse: ({ request }) => {
        const query = readListQuery(new URL(request.url), QUERY_KEYS)
        return {
          filter: parseFilter(query),
          grouped: parseGrouped(query.get('grouped')),
          page: parseBoundedInteger(query.get('page'), 1, Number.MAX_SAFE_INTEGER),
          perPage: parseBoundedInteger(query.get('perPage'), DEFAULT_PER_PAGE, MAX_PER_PAGE),
        }
      },
      pathname: BASE_PATH,
      policy: ANSWER_POLICY,
    }),
    defineRoute<{ readonly filter: ContractorAssistantQuestionAdminFilterInput }>({
      async handle({ context, input }): Promise<Response> {
        const { rows, truncated } = await dependencies.list.exportAll({
          context: context.scope,
          filter: input.filter,
        })
        return json({ data: rows, truncated }, 200)
      },
      method: 'GET',
      parse: ({ request }) => ({
        filter: parseFilter(readListQuery(new URL(request.url), EXPORT_QUERY_KEYS)),
      }),
      pathname: EXPORT_PATH,
      policy: ANSWER_POLICY,
    }),
    defineRoute<{
      readonly answerText: string
      readonly correlationId: string
      readonly questionId: string
    }>({
      async handle({ context, input }): Promise<Response> {
        await dependencies.answer({ ...input, context: context.scope })
        return new Response(null, { headers: { 'cache-control': 'no-store' }, status: 204 })
      },
      method: 'POST',
      async parse({ correlationId, pathParameters, request }) {
        const questionId = parseUuidPathIdentifier(pathParameters.id ?? '')
        const body = await parseBody(answerSchema, request)
        return { answerText: body.answer, correlationId, questionId }
      },
      pathname: ANSWER_PATH,
      policy: ANSWER_POLICY,
    }),
    defineRoute<{
      readonly correlationId: string
      readonly ids: readonly string[]
      readonly note: string
    }>({
      async handle({ context, input }): Promise<Response> {
        const items = await dependencies.close.markAutomated({ ...input, context: context.scope })
        return json({ data: items }, 200)
      },
      method: 'POST',
      async parse({ correlationId, request }) {
        const body = await parseBody(automationsSchema, request)
        return { correlationId, ids: [...new Set(body.ids)], note: body.note }
      },
      pathname: AUTOMATIONS_PATH,
      policy: ANSWER_POLICY,
    }),
    defineRoute<{ readonly correlationId: string; readonly ids: readonly string[] }>({
      async handle({ context, input }): Promise<Response> {
        const items = await dependencies.close.dismiss({ ...input, context: context.scope })
        return json({ data: items }, 200)
      },
      method: 'POST',
      async parse({ correlationId, request }) {
        const body = await parseBody(dismissalsSchema, request)
        return { correlationId, ids: [...new Set(body.ids)] }
      },
      pathname: DISMISSALS_PATH,
      policy: ANSWER_POLICY,
    }),
  ]
}
