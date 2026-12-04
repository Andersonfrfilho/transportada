/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 A1/A4/A9: o assistente do portal (`deliveries.track`).
 *
 * - `POST /client/me/assistant/questions` `{ text }` ou `{ suggestionId }`: corpo fechado (`.strict()`), nenhum
 *   recorte, documento ou empresa entra pelo payload; 30 perguntas por 5 min por usuário.
 * - `GET /client/me/assistant/questions`: as perguntas do próprio usuário e as respostas da equipe.
 * - `POST /client/me/assistant/questions/:id/read`: marca a resposta como lida; pergunta alheia é 404.
 */
import { z } from 'zod'

import { defineRoute } from '../../http/router.service.js'
import { parseBody, parseUuidPathIdentifier } from '../../http/request-parsing.service.js'
import {
  API_CLIENT_ASSISTANT_QUESTIONS_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import type {
  AskContractorAssistantUseCase,
  ContractorAssistantQuestionInput,
  ListMyContractorAssistantQuestionsUseCase,
  MarkContractorAssistantAnswerReadUseCase,
} from '../application/ask-contractor-assistant.use-case.js'
import {
  ASSISTANT_QUESTION_MAX_LENGTH,
  ASSISTANT_SUGGESTION_IDS,
} from '../domain/assistant/assistant.constant.js'
import { CONTRACTOR_REPORT_RATE_LIMIT } from './contractor-report-rate-limit.constant.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
const READ_PATH = `${API_CLIENT_ASSISTANT_QUESTIONS_PATH}/:id/read`

/** A9: o balde é por empresa e usuário, no Postgres (vale para todas as réplicas da API). */
const CONTRACTOR_ASSISTANT_RATE_LIMIT = {
  maxRequests: 30,
  scope: 'contractor-assistant',
  store: 'postgres',
  windowSeconds: 300,
} as const

const questionBodySchema = z.union([
  z.object({ text: z.string().trim().min(1).max(ASSISTANT_QUESTION_MAX_LENGTH) }).strict(),
  z.object({ suggestionId: z.enum(ASSISTANT_SUGGESTION_IDS) }).strict(),
])

export type ContractorAssistantRoutesDependencies = {
  readonly ask: AskContractorAssistantUseCase
  readonly listMine: ListMyContractorAssistantQuestionsUseCase
  readonly markRead: MarkContractorAssistantAnswerReadUseCase
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status,
  })
}

export function createContractorAssistantRoutes(
  dependencies: ContractorAssistantRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{
      readonly correlationId: string
      readonly question: ContractorAssistantQuestionInput
    }>({
      async handle({ context, input }): Promise<Response> {
        const result = await dependencies.ask({ ...input, context: context.scope })
        if (result.outcome === 'answered') {
          const { cards, intent, suggestions } = result.answer
          return json({ data: { cards, intent, outcome: result.outcome, suggestions } }, 200)
        }
        return json(
          {
            data: {
              outcome: result.outcome,
              questionId: result.questionId,
              suggestions: result.suggestions,
            },
          },
          200,
        )
      },
      method: 'POST',
      parse: async ({ correlationId, request }) => {
        const body = await parseBody(questionBodySchema, request)
        const question: ContractorAssistantQuestionInput =
          'text' in body
            ? { kind: 'text', text: body.text }
            : { kind: 'suggestion', suggestionId: body.suggestionId }
        return { correlationId, question }
      },
      pathname: API_CLIENT_ASSISTANT_QUESTIONS_PATH,
      policy: TRACK_POLICY,
      rateLimit: CONTRACTOR_ASSISTANT_RATE_LIMIT,
    }),
    defineRoute<undefined>({
      async handle({ context }): Promise<Response> {
        const questions = await dependencies.listMine({ context: context.scope })
        return json(
          {
            data: questions.map((question) => ({
              answer: question.answer,
              answerReadAt: question.answerReadAt,
              answeredAt: question.answeredAt,
              askedAt: question.askedAt,
              id: question.id,
              status: question.status,
              text: question.text,
            })),
          },
          200,
        )
      },
      method: 'GET',
      parse: () => undefined,
      pathname: API_CLIENT_ASSISTANT_QUESTIONS_PATH,
      policy: TRACK_POLICY,
      rateLimit: CONTRACTOR_REPORT_RATE_LIMIT,
    }),
    defineRoute<{ readonly questionId: string }>({
      async handle({ context, input }): Promise<Response> {
        await dependencies.markRead({ context: context.scope, questionId: input.questionId })
        return new Response(null, { headers: { 'cache-control': 'no-store' }, status: 204 })
      },
      method: 'POST',
      parse: ({ pathParameters }) => ({
        questionId: parseUuidPathIdentifier(pathParameters.id ?? ''),
      }),
      pathname: READ_PATH,
      policy: TRACK_POLICY,
      rateLimit: CONTRACTOR_REPORT_RATE_LIMIT,
    }),
  ]
}
