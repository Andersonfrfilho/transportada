/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.4: a equipe da transportada lê a fila de perguntas do portal, responde e trata em massa. Empresa e ator
 * vêm do contexto autenticado. Pergunta já tratada por outra pessoa é 409; a que não existe (ou é de outra empresa)
 * é 404 igual nos dois casos.
 */
import type { CompanyContext } from '../../../identity/domain/tenant-context.js'
import { HTTP_ERROR } from '../../../shared/api.constant.js'
import { ApiError } from '../../../shared/api.error.js'
import type {
  ContractorAssistantQuestionAdminFilter,
  ContractorAssistantQuestionAdminPort,
  ContractorAssistantQuestionAdminRow,
  ContractorAssistantQuestionBulkItem,
  ContractorAssistantQuestionGroup,
} from './contractor-assistant-question-admin.types.js'

/** A253: exportar "todos do filtro" tem teto, e a tela avisa quando o teto cortou. */
export const CONTRACTOR_ASSISTANT_QUESTION_EXPORT_LIMIT = 5000

export class PortalQuestionAlreadyHandledError extends ApiError {
  public constructor() {
    super({
      code: 'PORTAL_QUESTION_ALREADY_HANDLED',
      message: 'This portal question was already handled',
      status: 409,
    })
  }
}

export type ContractorAssistantQuestionAdminFilterInput = Omit<
  ContractorAssistantQuestionAdminFilter,
  'companyId'
>

export type ListContractorAssistantQuestionsForCompanyResult =
  | { readonly groups: readonly ContractorAssistantQuestionGroup[]; readonly total: number }
  | { readonly rows: readonly ContractorAssistantQuestionAdminRow[]; readonly total: number }

/** Quem foi respondido: o aviso por e-mail (T4.5) sai daqui, e a falha do aviso nunca desfaz a resposta. */
export type ContractorAssistantAnsweredNotifier = (input: {
  readonly companyId: string
  readonly questionId: string
  readonly userId: string
}) => Promise<void>

export function createListContractorAssistantQuestionsForCompanyUseCase(dependencies: {
  readonly questions: ContractorAssistantQuestionAdminPort
}) {
  return {
    async exportAll(input: {
      readonly context: CompanyContext
      readonly filter: ContractorAssistantQuestionAdminFilterInput
    }): Promise<{
      readonly rows: readonly ContractorAssistantQuestionAdminRow[]
      readonly truncated: boolean
    }> {
      const rows = await dependencies.questions.listAll({
        ...input.filter,
        companyId: input.context.companyId,
        limit: CONTRACTOR_ASSISTANT_QUESTION_EXPORT_LIMIT + 1,
      })
      const truncated = rows.length > CONTRACTOR_ASSISTANT_QUESTION_EXPORT_LIMIT
      return {
        rows: truncated ? rows.slice(0, CONTRACTOR_ASSISTANT_QUESTION_EXPORT_LIMIT) : rows,
        truncated,
      }
    },
    async list(input: {
      readonly context: CompanyContext
      readonly filter: ContractorAssistantQuestionAdminFilterInput
      readonly grouped: boolean
      readonly page: number
      readonly perPage: number
    }): Promise<ListContractorAssistantQuestionsForCompanyResult> {
      const params = {
        ...input.filter,
        companyId: input.context.companyId,
        page: input.page,
        perPage: input.perPage,
      }
      return input.grouped
        ? dependencies.questions.listGrouped(params)
        : dependencies.questions.listPage(params)
    },
  }
}

export function createAnswerContractorAssistantQuestionUseCase(dependencies: {
  readonly clock: () => Date
  readonly notifyAnswered?: ContractorAssistantAnsweredNotifier
  readonly questions: ContractorAssistantQuestionAdminPort
}) {
  return async (input: {
    readonly answerText: string
    readonly context: CompanyContext
    readonly correlationId: string
    readonly questionId: string
  }): Promise<void> => {
    const result = await dependencies.questions.answer({
      actorUserId: input.context.userId,
      answerText: input.answerText,
      companyId: input.context.companyId,
      correlationId: input.correlationId,
      now: dependencies.clock(),
      questionId: input.questionId,
    })
    if (result.outcome === 'not_found') throw new ApiError(HTTP_ERROR.notFound)
    if (result.outcome !== 'answered') throw new PortalQuestionAlreadyHandledError()
    await dependencies.notifyAnswered?.({
      companyId: input.context.companyId,
      questionId: result.questionId,
      userId: result.askedByUserId,
    })
  }
}

export function createCloseContractorAssistantQuestionsUseCase(dependencies: {
  readonly clock: () => Date
  readonly questions: ContractorAssistantQuestionAdminPort
}) {
  type BulkInput = {
    readonly context: CompanyContext
    readonly correlationId: string
    readonly ids: readonly string[]
  }
  const base = (input: BulkInput) => ({
    actorUserId: input.context.userId,
    companyId: input.context.companyId,
    correlationId: input.correlationId,
    ids: input.ids,
    now: dependencies.clock(),
  })

  return {
    dismiss: (input: BulkInput): Promise<readonly ContractorAssistantQuestionBulkItem[]> =>
      dependencies.questions.dismissMany(base(input)),
    markAutomated: (
      input: BulkInput & { readonly note: string },
    ): Promise<readonly ContractorAssistantQuestionBulkItem[]> =>
      dependencies.questions.markAutomatedMany({ ...base(input), note: input.note }),
  }
}
