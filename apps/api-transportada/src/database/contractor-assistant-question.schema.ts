/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 A4 (ADR-0118): a pergunta do portal que o assistente não soube responder, a fila da equipe. `text`,
 * `normalized_text`, `tokens`, `signature` e `answer_text` são conteúdo do cliente: nunca em log (A8). Os ids de
 * usuário ficam sem chave estrangeira, como nas outras tabelas do portal: são rastro e não podem travar a linha.
 *
 * O índice único parcial impede duas pendentes iguais do mesmo usuário; a janela de 24 h para as já tratadas é
 * conferida no repositório (A4).
 */
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import { ASSISTANT_QUESTION_MAX_LENGTH } from '../contractor-portal/domain/assistant/assistant.constant.js'
import {
  CONTRACTOR_ASSISTANT_ANSWER_MAX_LENGTH,
  CONTRACTOR_ASSISTANT_QUESTION_STATUS,
  CONTRACTOR_ASSISTANT_QUESTION_STATUSES,
  type ContractorAssistantQuestionStatus,
} from '../shared/contractor-assistant-question.constant.js'
import { contractors } from './delivery-client.schema.js'
import { companies, userCompanyMemberships } from './identity.schema.js'
import { inList } from './schema-check.constant.js'

const raw = (value: string): ReturnType<typeof sql.raw> => sql.raw(value)
const withTimezone = { withTimezone: true } as const

export const contractorAssistantQuestions = pgTable(
  'contractor_assistant_questions',
  {
    id: uuid().primaryKey(),
    companyId: uuid('company_id').notNull(),
    /** O contratante quando o recorte é de um só; admin sem vínculo (todos os contratantes) grava nulo. */
    contractorId: uuid('contractor_id'),
    askedByUserId: uuid('asked_by_user_id').notNull(),
    membershipId: uuid('membership_id').notNull(),
    text: varchar({ length: ASSISTANT_QUESTION_MAX_LENGTH }).notNull(),
    normalizedText: text('normalized_text').notNull(),
    tokens: text().array().notNull(),
    signature: text().notNull(),
    status: varchar({ length: 16 })
      .$type<ContractorAssistantQuestionStatus>()
      .notNull()
      .default(CONTRACTOR_ASSISTANT_QUESTION_STATUS.pending),
    answerText: varchar('answer_text', { length: CONTRACTOR_ASSISTANT_ANSWER_MAX_LENGTH }),
    answeredByUserId: uuid('answered_by_user_id'),
    answeredAt: timestamp('answered_at', withTimezone),
    answerReadAt: timestamp('answer_read_at', withTimezone),
    automationNote: text('automation_note'),
    createdAt: timestamp('created_at', withTimezone).notNull().defaultNow(),
    handledAt: timestamp('handled_at', withTimezone),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'contractor_assistant_questions_company_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.membershipId, table.companyId],
      foreignColumns: [userCompanyMemberships.id, userCompanyMemberships.companyId],
      name: 'contractor_assistant_questions_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.contractorId],
      foreignColumns: [contractors.companyId, contractors.id],
      name: 'contractor_assistant_questions_contractor_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    index('contractor_assistant_questions_company_status_idx').on(
      table.companyId,
      table.status,
      table.createdAt.desc(),
    ),
    index('contractor_assistant_questions_company_signature_idx').on(
      table.companyId,
      table.signature,
    ),
    index('contractor_assistant_questions_user_idx').on(
      table.companyId,
      table.askedByUserId,
      table.createdAt.desc(),
    ),
    uniqueIndex('contractor_assistant_questions_pending_dedup_idx')
      .on(table.companyId, table.askedByUserId, table.normalizedText)
      .where(sql`${table.status} = 'pending'`),
    check(
      'contractor_assistant_questions_status_check',
      sql`${table.status} in (${raw(inList(CONTRACTOR_ASSISTANT_QUESTION_STATUSES))})`,
    ),
    check(
      'contractor_assistant_questions_handled_check',
      sql`(${table.status} = 'pending') = (${table.handledAt} is null)`,
    ),
    check(
      'contractor_assistant_questions_answered_check',
      sql`(${table.status} = 'answered') = (${table.answerText} is not null and ${table.answeredByUserId} is not null and ${table.answeredAt} is not null)`,
    ),
    check(
      'contractor_assistant_questions_read_check',
      sql`${table.answerReadAt} is null or ${table.status} = 'answered'`,
    ),
  ],
)
