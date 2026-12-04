/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.3: a fila de perguntas do assistente, do lado do portal. Toda consulta filtra empresa **e** usuário que
 * perguntou: a pergunta de outro usuário (mesma empresa ou não) não existe para quem lê.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm'

import { contractorAssistantQuestions } from '../../database/contractor-assistant-question.schema.js'
import {
  CONTRACTOR_ASSISTANT_QUESTION_DEDUPLICATION_HOURS,
  CONTRACTOR_ASSISTANT_QUESTION_STATUS,
  type ContractorAssistantQuestionStatus,
} from '../../shared/contractor-assistant-question.constant.js'
import type {
  ContractorAssistantQuestionPort,
  ContractorAssistantQuestionPortalStatus,
  OwnContractorAssistantQuestionParams,
  RecordContractorAssistantQuestionParams,
} from '../application/assistant/contractor-assistant-question.types.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const HOUR_MS = 60 * 60 * 1000

function toPortalStatus(
  status: ContractorAssistantQuestionStatus,
): ContractorAssistantQuestionPortalStatus {
  if (status === CONTRACTOR_ASSISTANT_QUESTION_STATUS.pending) return 'pending'
  if (status === CONTRACTOR_ASSISTANT_QUESTION_STATUS.answered) return 'answered'
  return 'closed'
}

function ownQuestion(params: Pick<OwnContractorAssistantQuestionParams, 'companyId' | 'userId'>) {
  return and(
    eq(contractorAssistantQuestions.companyId, params.companyId),
    eq(contractorAssistantQuestions.askedByUserId, params.userId),
  )
}

/** B3: além de ser do usuário, a pergunta tem de ser de um contratante do recorte atual (ou sem contratante). */
function ownQuestionInScope(params: OwnContractorAssistantQuestionParams) {
  return and(
    ownQuestion(params),
    or(
      isNull(contractorAssistantQuestions.contractorId),
      inArray(contractorAssistantQuestions.contractorId, [...params.contractorIds]),
    ),
  )
}

export class DrizzleContractorAssistantQuestionRepository
  implements ContractorAssistantQuestionPort
{
  public constructor(private readonly database: Database) {}

  public readonly recordUnanswered = async (params: RecordContractorAssistantQuestionParams) => {
    const existing = await this.findDuplicate(params)
    if (existing !== undefined) return { created: false, questionId: existing }

    const [inserted] = await this.database
      .insert(contractorAssistantQuestions)
      .values({
        companyId: params.companyId,
        contractorId: params.contractorId,
        askedByUserId: params.userId,
        membershipId: params.membershipId,
        createdAt: params.now,
        id: params.newId,
        normalizedText: params.draft.normalizedText,
        signature: params.draft.signature,
        status: CONTRACTOR_ASSISTANT_QUESTION_STATUS.pending,
        text: params.text,
        tokens: [...params.draft.tokens],
      })
      .onConflictDoNothing()
      .returning({ id: contractorAssistantQuestions.id })
    if (inserted !== undefined) return { created: true, questionId: inserted.id }

    // Corrida com outra aba: a pendente igual entrou entre a busca e o insert.
    const raced = await this.findDuplicate(params)
    if (raced === undefined) throw new Error('the pending duplicate vanished after the conflict')
    return { created: false, questionId: raced }
  }

  public readonly listOwn = async (
    params: OwnContractorAssistantQuestionParams & { readonly limit: number },
  ) => {
    const rows = await this.database
      .select({
        answer: contractorAssistantQuestions.answerText,
        answerReadAt: contractorAssistantQuestions.answerReadAt,
        answeredAt: contractorAssistantQuestions.answeredAt,
        askedAt: contractorAssistantQuestions.createdAt,
        id: contractorAssistantQuestions.id,
        status: contractorAssistantQuestions.status,
        text: contractorAssistantQuestions.text,
      })
      .from(contractorAssistantQuestions)
      .where(ownQuestionInScope(params))
      .orderBy(desc(contractorAssistantQuestions.createdAt), desc(contractorAssistantQuestions.id))
      .limit(params.limit)

    return rows.map((row) => {
      const status = toPortalStatus(row.status)
      return {
        answer: status === 'answered' ? row.answer : null,
        answerReadAt: row.answerReadAt?.toISOString() ?? null,
        answeredAt: status === 'answered' ? (row.answeredAt?.toISOString() ?? null) : null,
        askedAt: row.askedAt.toISOString(),
        id: row.id,
        status,
        text: row.text,
      }
    })
  }

  /** Idempotente: marcar de novo, ou marcar a que ainda não foi respondida, não muda nada e não é erro. */
  public readonly markAnswerRead = async (
    params: OwnContractorAssistantQuestionParams & {
      readonly now: Date
      readonly questionId: string
    },
  ) => {
    const isUnreadAnswer = sql`${contractorAssistantQuestions.status} = ${CONTRACTOR_ASSISTANT_QUESTION_STATUS.answered} and ${contractorAssistantQuestions.answerReadAt} is null`
    const rows = await this.database
      .update(contractorAssistantQuestions)
      .set({
        answerReadAt: sql`case when ${isUnreadAnswer} then ${params.now.toISOString()}::timestamptz else ${contractorAssistantQuestions.answerReadAt} end`,
      })
      .where(
        and(eq(contractorAssistantQuestions.id, params.questionId), ownQuestionInScope(params)),
      )
      .returning({ id: contractorAssistantQuestions.id })
    return rows.length > 0
  }

  /** A4: a pendente igual sempre conta; a já tratada só dentro das últimas 24 h. */
  private async findDuplicate(params: RecordContractorAssistantQuestionParams) {
    const windowStart = new Date(
      params.now.getTime() - CONTRACTOR_ASSISTANT_QUESTION_DEDUPLICATION_HOURS * HOUR_MS,
    )
    const [row] = await this.database
      .select({ id: contractorAssistantQuestions.id })
      .from(contractorAssistantQuestions)
      .where(
        and(
          ownQuestion(params),
          eq(contractorAssistantQuestions.normalizedText, params.draft.normalizedText),
          or(
            eq(contractorAssistantQuestions.status, CONTRACTOR_ASSISTANT_QUESTION_STATUS.pending),
            gt(contractorAssistantQuestions.createdAt, windowStart),
          ),
        ),
      )
      .orderBy(desc(contractorAssistantQuestions.createdAt))
      .limit(1)
    return row?.id
  }
}
