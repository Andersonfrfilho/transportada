/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 A1/A4/A8 (ADR-0118): o assistente do portal. Recurso desligado na empresa responde 404 antes de qualquer
 * consulta; o recorte sai só de `resolveScope`; sem resposta, a pergunta vai para a fila (sem duplicar em 24 h).
 *
 * O texto da pergunta é conteúdo do cliente: o log leva só `questionId`, intent, motivo e resultado (A8).
 */
import type { ContractorPortalSettingsPort } from '../../companies/application/contractor-portal-settings.port.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { safeLogInfo } from '../../logging/safe-logger.service.js'
import { HTTP_ERROR } from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import type { ApiLogger } from '../../shared/api.types.js'
import type { AssistantSuggestionId } from '../domain/assistant/assistant.constant.js'
import { buildAssistantSuggestionQuery } from '../domain/assistant/assistant-suggestion.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import type {
  ContractorAssistantQuestionPort,
  ContractorAssistantQuestionView,
} from './assistant/contractor-assistant-question.types.js'
import type {
  AskContractorAssistant,
  ContractorAssistantAnswer,
  ContractorAssistantResponderPort,
} from './assistant/contractor-assistant.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

export const CONTRACTOR_ASSISTANT_QUESTION_LOG = 'contractor_assistant_question'
/** "Minhas perguntas": a retenção é de 180 dias (A8), e o portal mostra as mais recentes. */
const OWN_QUESTIONS_LIMIT = 50

export type ContractorAssistantQuestionInput =
  | { readonly kind: 'suggestion'; readonly suggestionId: AssistantSuggestionId }
  | { readonly kind: 'text'; readonly text: string }

export type AskContractorAssistantUseCaseResult =
  | { readonly answer: ContractorAssistantAnswer; readonly outcome: 'answered' }
  | {
      readonly outcome: 'unanswered'
      /** `null` quando não havia o que guardar (texto só de pontuação). */
      readonly questionId: string | null
      readonly suggestions: readonly AssistantSuggestionId[]
    }

export type AskContractorAssistantUseCase = (input: {
  readonly context: CompanyContext
  readonly correlationId: string
  readonly question: ContractorAssistantQuestionInput
}) => Promise<AskContractorAssistantUseCaseResult>

type FeatureDependencies = {
  readonly settings: Pick<ContractorPortalSettingsPort, 'find'>
}

async function assertAssistantEnabled(
  settings: FeatureDependencies['settings'],
  context: CompanyContext,
): Promise<void> {
  const current = await settings.find({ companyId: context.companyId })
  if (!current.assistantEnabled) throw new ApiError(HTTP_ERROR.notFound)
}

/** A4: a pergunta é do contratante quando o recorte é de um só; admin sem vínculo (todos) grava nulo. */
function singleContractorOf(scope: ContractorScope): string | null {
  return scope.contractorIds.length === 1 ? (scope.contractorIds[0] ?? null) : null
}

export function createAskContractorAssistantUseCase(
  dependencies: FeatureDependencies & {
    readonly ask: AskContractorAssistant
    readonly clock: () => Date
    readonly logger: ApiLogger
    readonly newId: () => string
    readonly portal: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
    readonly questions: Pick<ContractorAssistantQuestionPort, 'recordUnanswered'>
    readonly responder: ContractorAssistantResponderPort
  },
): AskContractorAssistantUseCase {
  function log(fields: Readonly<Record<string, unknown>>): void {
    safeLogInfo({
      logger: dependencies.logger,
      message: CONTRACTOR_ASSISTANT_QUESTION_LOG,
      metadata: fields,
    })
  }

  return async ({ context, correlationId, question }) => {
    await assertAssistantEnabled(dependencies.settings, context)
    const startedAt = performance.now()
    const scope = await dependencies.portal.resolveScope({ context })
    const base = { companyId: context.companyId, correlationId, source: question.kind }

    if (question.kind === 'suggestion') {
      const now = dependencies.clock()
      const query = buildAssistantSuggestionQuery({ now, suggestionId: question.suggestionId })
      const answer = await dependencies.responder.answer({ context, now, query, scope })
      log({ ...base, durationMs: elapsed(startedAt), intent: answer.intent, outcome: 'answered' })
      return { answer, outcome: 'answered' }
    }

    const result = await dependencies.ask({ context, scope, text: question.text })
    if (result.outcome === 'answered') {
      log({
        ...base,
        durationMs: elapsed(startedAt),
        intent: result.answer.intent,
        outcome: 'answered',
      })
      return result
    }

    const { draft } = result
    const recorded =
      draft.reason === 'empty'
        ? null
        : await dependencies.questions.recordUnanswered({
            companyId: context.companyId,
            contractorId: singleContractorOf(scope),
            draft,
            membershipId: context.membershipId,
            newId: dependencies.newId(),
            now: dependencies.clock(),
            text: question.text,
            userId: context.userId,
          })
    log({
      ...base,
      deduplicated: recorded === null ? null : !recorded.created,
      durationMs: elapsed(startedAt),
      hint: draft.hint,
      outcome: 'unanswered',
      questionId: recorded?.questionId ?? null,
      reason: draft.reason,
    })
    return {
      outcome: 'unanswered',
      questionId: recorded?.questionId ?? null,
      suggestions: result.suggestions,
    }
  }
}

function elapsed(startedAt: number): number {
  return Math.round(performance.now() - startedAt)
}

export type ListMyContractorAssistantQuestionsUseCase = (input: {
  readonly context: CompanyContext
}) => Promise<readonly ContractorAssistantQuestionView[]>

export function createListMyContractorAssistantQuestionsUseCase(
  dependencies: FeatureDependencies & {
    readonly portal: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
    readonly questions: Pick<ContractorAssistantQuestionPort, 'listOwn'>
  },
): ListMyContractorAssistantQuestionsUseCase {
  return async ({ context }) => {
    await assertAssistantEnabled(dependencies.settings, context)
    const scope = await dependencies.portal.resolveScope({ context })
    return dependencies.questions.listOwn({
      companyId: context.companyId,
      contractorIds: scope.contractorIds,
      limit: OWN_QUESTIONS_LIMIT,
      userId: context.userId,
    })
  }
}

export type MarkContractorAssistantAnswerReadUseCase = (input: {
  readonly context: CompanyContext
  readonly questionId: string
}) => Promise<void>

/** Pergunta de outro usuário ou de outra empresa responde igual à que não existe: 404. */
export function createMarkContractorAssistantAnswerReadUseCase(
  dependencies: FeatureDependencies & {
    readonly clock: () => Date
    readonly portal: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
    readonly questions: Pick<ContractorAssistantQuestionPort, 'markAnswerRead'>
  },
): MarkContractorAssistantAnswerReadUseCase {
  return async ({ context, questionId }) => {
    await assertAssistantEnabled(dependencies.settings, context)
    const scope = await dependencies.portal.resolveScope({ context })
    const found = await dependencies.questions.markAnswerRead({
      companyId: context.companyId,
      contractorIds: scope.contractorIds,
      now: dependencies.clock(),
      questionId,
      userId: context.userId,
    })
    if (!found) throw new ApiError(HTTP_ERROR.notFound)
  }
}
