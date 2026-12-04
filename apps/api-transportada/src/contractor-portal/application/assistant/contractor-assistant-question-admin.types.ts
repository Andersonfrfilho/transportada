/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.4: a fila de perguntas do portal vista pela equipe (`portal-questions.answer`). Texto de pergunta e de
 * resposta é conteúdo do cliente: sai pela rota para quem tem a permissão, e nunca para log nem auditoria.
 */
import type { ContractorAssistantQuestionStatus } from '../../../shared/contractor-assistant-question.constant.js'

export type ContractorAssistantQuestionAdminFilter = {
  readonly companyId: string
  readonly from: Date | undefined
  readonly search: string | undefined
  readonly status: ContractorAssistantQuestionStatus | undefined
  readonly until: Date | undefined
}

export type ContractorAssistantQuestionAdminRow = {
  readonly answer: string | null
  readonly answeredAt: string | null
  readonly askedAt: string
  readonly askerName: string | null
  readonly automationNote: string | null
  readonly contractorName: string | null
  readonly handledAt: string | null
  readonly id: string
  readonly status: ContractorAssistantQuestionStatus
  readonly text: string
}

/** Perguntas parecidas (mesma assinatura) viram uma linha: a equipe responde a uma e trata o resto junto. */
export type ContractorAssistantQuestionGroup = {
  readonly count: number
  readonly firstAskedAt: string
  readonly lastAskedAt: string
  readonly pendingCount: number
  /** Até 100 pendentes do grupo, para as ações em massa. */
  readonly pendingQuestionIds: readonly string[]
  readonly sampleText: string
  readonly signature: string
}

export type ContractorAssistantQuestionBulkOutcome = 'already_handled' | 'done' | 'not_found'

export type ContractorAssistantQuestionBulkItem = {
  readonly id: string
  readonly outcome: ContractorAssistantQuestionBulkOutcome
}

export type ContractorAssistantAnswerResult =
  | { readonly outcome: 'already_handled' | 'not_found' }
  | {
      readonly askedByUserId: string
      readonly outcome: 'answered'
      readonly questionId: string
    }

type AdminActorParams = {
  readonly actorUserId: string
  readonly companyId: string
  readonly correlationId: string
  readonly now: Date
}

export type ContractorAssistantQuestionAdminPort = {
  readonly answer: (
    params: AdminActorParams & { readonly answerText: string; readonly questionId: string },
  ) => Promise<ContractorAssistantAnswerResult>
  readonly dismissMany: (
    params: AdminActorParams & { readonly ids: readonly string[] },
  ) => Promise<readonly ContractorAssistantQuestionBulkItem[]>
  readonly listAll: (
    params: ContractorAssistantQuestionAdminFilter & { readonly limit: number },
  ) => Promise<readonly ContractorAssistantQuestionAdminRow[]>
  readonly listGrouped: (
    params: ContractorAssistantQuestionAdminFilter & {
      readonly page: number
      readonly perPage: number
    },
  ) => Promise<{
    readonly groups: readonly ContractorAssistantQuestionGroup[]
    readonly total: number
  }>
  readonly listPage: (
    params: ContractorAssistantQuestionAdminFilter & {
      readonly page: number
      readonly perPage: number
    },
  ) => Promise<{
    readonly rows: readonly ContractorAssistantQuestionAdminRow[]
    readonly total: number
  }>
  readonly markAutomatedMany: (
    params: AdminActorParams & { readonly ids: readonly string[]; readonly note: string },
  ) => Promise<readonly ContractorAssistantQuestionBulkItem[]>
}
