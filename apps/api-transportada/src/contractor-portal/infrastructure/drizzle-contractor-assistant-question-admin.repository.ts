/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.4: a fila de perguntas do portal do lado da equipe. Toda consulta e toda escrita filtra a empresa do
 * contexto. Responder é `UPDATE ... WHERE status = 'pending'`: duas pessoas respondendo, só a primeira vence. A trilha
 * de auditoria leva ator, pergunta e ação — nunca o texto da pergunta nem o da resposta (A8, A10).
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, desc, eq, gte, ilike, inArray, lt, or, sql } from 'drizzle-orm'

import { contractorAssistantQuestions as questions } from '../../database/contractor-assistant-question.schema.js'
import { auditLogs } from '../../database/fiscal-operation.schema.js'
import {
  CONTRACTOR_ASSISTANT_QUESTION_STATUS,
  type ContractorAssistantQuestionStatus,
} from '../../shared/contractor-assistant-question.constant.js'
import { escapeLike } from '../../trips/infrastructure/trip-report-document-filters.query.js'
import type {
  ContractorAssistantAnswerResult,
  ContractorAssistantQuestionAdminFilter,
  ContractorAssistantQuestionAdminPort,
  ContractorAssistantQuestionAdminRow,
  ContractorAssistantQuestionBulkItem,
  ContractorAssistantQuestionGroup,
} from '../application/assistant/contractor-assistant-question-admin.types.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

const AUDIT_ENTITY = 'contractor_assistant_question'
const AUDIT_PERMISSION = 'portal-questions.answer'
export const ASSISTANT_QUESTION_AUDIT_ACTION = {
  answer: 'contractor.assistant-question.answer',
  automate: 'contractor.assistant-question.automate',
  dismiss: 'contractor.assistant-question.dismiss',
} as const
const GROUP_PENDING_IDS_LIMIT = 100

const ASKER_NAME_SQL = sql<string | null>`(
  select profile.name from identity_user_profiles profile
  where profile.user_id = ${questions.askedByUserId} limit 1
)`
const CONTRACTOR_NAME_SQL = sql<string | null>`(
  select nullif(client.display_name, '') from contractors client
  where client.company_id = ${questions.companyId} and client.id = ${questions.contractorId} limit 1
)`

type ActorParams = {
  readonly actorUserId: string
  readonly companyId: string
  readonly correlationId: string
  readonly now: Date
}

function buildWhere(filter: ContractorAssistantQuestionAdminFilter) {
  const pattern = filter.search === undefined ? undefined : `%${escapeLike(filter.search)}%`
  return and(
    eq(questions.companyId, filter.companyId),
    filter.status === undefined ? undefined : eq(questions.status, filter.status),
    filter.from === undefined ? undefined : gte(questions.createdAt, filter.from),
    filter.until === undefined ? undefined : lt(questions.createdAt, filter.until),
    pattern === undefined
      ? undefined
      : or(
          ilike(questions.text, pattern),
          ilike(ASKER_NAME_SQL, pattern),
          ilike(CONTRACTOR_NAME_SQL, pattern),
        ),
  )
}

const ROW_COLUMNS = {
  answer: questions.answerText,
  answeredAt: questions.answeredAt,
  askedAt: questions.createdAt,
  askerName: ASKER_NAME_SQL.as('asker_name'),
  automationNote: questions.automationNote,
  contractorName: CONTRACTOR_NAME_SQL.as('contractor_name'),
  handledAt: questions.handledAt,
  id: questions.id,
  status: questions.status,
  text: questions.text,
}

function toRow(
  row: Awaited<ReturnType<typeof selectRows>>[number],
): ContractorAssistantQuestionAdminRow {
  return {
    answer: row.answer,
    answeredAt: row.answeredAt?.toISOString() ?? null,
    askedAt: row.askedAt.toISOString(),
    askerName: row.askerName,
    automationNote: row.automationNote,
    contractorName: row.contractorName,
    handledAt: row.handledAt?.toISOString() ?? null,
    id: row.id,
    status: row.status,
    text: row.text,
  }
}

function selectRows(
  database: Database,
  filter: ContractorAssistantQuestionAdminFilter,
  window: { readonly limit: number; readonly offset: number },
) {
  return database
    .select(ROW_COLUMNS)
    .from(questions)
    .where(buildWhere(filter))
    .orderBy(desc(questions.createdAt), desc(questions.id))
    .limit(window.limit)
    .offset(window.offset)
}

async function writeAudit(
  transaction: Transaction,
  params: ActorParams & { readonly action: string; readonly questionIds: readonly string[] },
): Promise<void> {
  if (params.questionIds.length === 0) return
  await transaction.insert(auditLogs).values(
    params.questionIds.map((questionId) => ({
      action: params.action,
      actorUserId: params.actorUserId,
      companyId: params.companyId,
      correlationId: params.correlationId,
      entityId: questionId,
      entityType: AUDIT_ENTITY,
      permission: AUDIT_PERMISSION,
      targetId: questionId,
      targetType: AUDIT_ENTITY,
    })),
  )
}

export class DrizzleContractorAssistantQuestionAdminRepository
  implements ContractorAssistantQuestionAdminPort
{
  public constructor(private readonly database: Database) {}

  public readonly listPage: ContractorAssistantQuestionAdminPort['listPage'] = async (params) => {
    const [rows, [counted]] = await Promise.all([
      selectRows(this.database, params, {
        limit: params.perPage,
        offset: (params.page - 1) * params.perPage,
      }),
      this.database
        .select({ total: sql<number>`count(*)::int` })
        .from(questions)
        .where(buildWhere(params)),
    ])
    return { rows: rows.map(toRow), total: counted?.total ?? 0 }
  }

  public readonly listAll: ContractorAssistantQuestionAdminPort['listAll'] = async (params) => {
    const rows = await selectRows(this.database, params, { limit: params.limit, offset: 0 })
    return rows.map(toRow)
  }

  public readonly listGrouped: ContractorAssistantQuestionAdminPort['listGrouped'] = async (
    params,
  ) => {
    const where = buildWhere(params)
    const pending = sql`${questions.status} = ${CONTRACTOR_ASSISTANT_QUESTION_STATUS.pending}`
    const [rows, [counted]] = await Promise.all([
      this.database
        .select({
          count: sql<number>`count(*)::int`,
          firstAskedAt: sql<Date>`min(${questions.createdAt})`.mapWith(
            (value) => new Date(value as Date),
          ),
          lastAskedAt: sql<Date>`max(${questions.createdAt})`.mapWith(
            (value) => new Date(value as Date),
          ),
          pendingCount: sql<number>`(count(*) filter (where ${pending}))::int`,
          pendingIds: sql<
            string | null
          >`(string_agg(${questions.id}::text, ',' order by ${questions.createdAt}) filter (where ${pending}))`,
          sampleText: sql<string>`(array_agg(${questions.text} order by ${questions.createdAt} desc))[1]`,
          signature: questions.signature,
        })
        .from(questions)
        .where(where)
        .groupBy(questions.signature)
        .orderBy(sql`max(${questions.createdAt}) desc`, questions.signature)
        .limit(params.perPage)
        .offset((params.page - 1) * params.perPage),
      this.database
        .select({ total: sql<number>`count(distinct ${questions.signature})::int` })
        .from(questions)
        .where(where),
    ])
    const groups: ContractorAssistantQuestionGroup[] = rows.map((row) => ({
      count: row.count,
      firstAskedAt: row.firstAskedAt.toISOString(),
      lastAskedAt: row.lastAskedAt.toISOString(),
      pendingCount: row.pendingCount,
      pendingQuestionIds: (row.pendingIds?.split(',') ?? []).slice(0, GROUP_PENDING_IDS_LIMIT),
      sampleText: row.sampleText,
      signature: row.signature,
    }))
    return { groups, total: counted?.total ?? 0 }
  }

  public readonly answer: ContractorAssistantQuestionAdminPort['answer'] = (params) =>
    this.database.transaction(async (transaction): Promise<ContractorAssistantAnswerResult> => {
      const [updated] = await transaction
        .update(questions)
        .set({
          answerText: params.answerText,
          answeredAt: params.now,
          answeredByUserId: params.actorUserId,
          handledAt: params.now,
          status: CONTRACTOR_ASSISTANT_QUESTION_STATUS.answered,
        })
        .where(this.pendingQuestion(params.companyId, params.questionId))
        .returning({ askedByUserId: questions.askedByUserId, id: questions.id })
      if (updated === undefined) {
        const exists = await this.exists(transaction, params.companyId, params.questionId)
        return { outcome: exists ? 'already_handled' : 'not_found' }
      }
      await writeAudit(transaction, {
        ...params,
        action: ASSISTANT_QUESTION_AUDIT_ACTION.answer,
        questionIds: [updated.id],
      })
      return { askedByUserId: updated.askedByUserId, outcome: 'answered', questionId: updated.id }
    })

  public readonly markAutomatedMany: ContractorAssistantQuestionAdminPort['markAutomatedMany'] = (
    params,
  ) =>
    this.closeMany(params, {
      action: ASSISTANT_QUESTION_AUDIT_ACTION.automate,
      note: params.note,
      status: CONTRACTOR_ASSISTANT_QUESTION_STATUS.automated,
    })

  public readonly dismissMany: ContractorAssistantQuestionAdminPort['dismissMany'] = (params) =>
    this.closeMany(params, {
      action: ASSISTANT_QUESTION_AUDIT_ACTION.dismiss,
      note: null,
      status: CONTRACTOR_ASSISTANT_QUESTION_STATUS.dismissed,
    })

  private pendingQuestion(companyId: string, questionId: string) {
    return and(
      eq(questions.companyId, companyId),
      eq(questions.id, questionId),
      eq(questions.status, CONTRACTOR_ASSISTANT_QUESTION_STATUS.pending),
    )
  }

  private async exists(
    transaction: Transaction,
    companyId: string,
    questionId: string,
  ): Promise<boolean> {
    const [row] = await transaction
      .select({ id: questions.id })
      .from(questions)
      .where(and(eq(questions.companyId, companyId), eq(questions.id, questionId)))
      .limit(1)
    return row !== undefined
  }

  private closeMany(
    params: ActorParams & { readonly ids: readonly string[] },
    change: {
      readonly action: string
      readonly note: string | null
      readonly status: ContractorAssistantQuestionStatus
    },
  ): Promise<readonly ContractorAssistantQuestionBulkItem[]> {
    return this.database.transaction(async (transaction) => {
      const updated = await transaction
        .update(questions)
        .set({ automationNote: change.note, handledAt: params.now, status: change.status })
        .where(
          and(
            eq(questions.companyId, params.companyId),
            inArray(questions.id, [...params.ids]),
            eq(questions.status, CONTRACTOR_ASSISTANT_QUESTION_STATUS.pending),
          ),
        )
        .returning({ id: questions.id })
      const doneIds = new Set(updated.map((row) => row.id))
      await writeAudit(transaction, {
        ...params,
        action: change.action,
        questionIds: [...doneIds],
      })
      const existing = await transaction
        .select({ id: questions.id })
        .from(questions)
        .where(
          and(eq(questions.companyId, params.companyId), inArray(questions.id, [...params.ids])),
        )
      const existingIds = new Set(existing.map((row) => row.id))
      return params.ids.map((id) => ({
        id,
        outcome: doneIds.has(id) ? 'done' : existingIds.has(id) ? 'already_handled' : 'not_found',
      }))
    })
  }
}
