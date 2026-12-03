/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.8 contra Postgres de verdade: sai a pergunta tratada há mais de 180 dias (qualquer estado tratado); ficam a
 * pendente velha, a tratada recente e a de limite. As chaves estrangeiras são suspensas só na transação de preparo.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import { createContractorAssistantQuestionPurgeRoutine } from '../src/contractor-assistant-question-purge/application/contractor-assistant-question-purge.routine.js'
import { createDrizzlePurgeHandledContractorAssistantQuestions } from '../src/contractor-assistant-question-purge/infrastructure/drizzle-contractor-assistant-question-purge.repository.js'
import type { JobRoutineContext } from '../src/job-run/application/job-routine.port.js'

const databaseUrl = process.env.DATABASE_URL
const describeDatabase = databaseUrl ? describe : describe.skip

const SILENT_LOGGER = {
  debug: () => undefined,
  error: () => undefined,
  info: () => undefined,
  warn: () => undefined,
}
const CONTEXT: JobRoutineContext = {
  correlationId: 'purge-integration',
  executionId: 'execution-1',
  isStopRequested: () => false,
  job: 'contractor-assistant-question.purge',
  origin: 'schedule',
}

describeDatabase('expurgo das perguntas do portal (integration)', () => {
  const companyId = crypto.randomUUID()
  const ids = {
    answeredOld: crypto.randomUUID(),
    dismissedOld: crypto.randomUUID(),
    handledRecent: crypto.randomUUID(),
    pendingOld: crypto.randomUUID(),
  }
  const provider = createDrizzleProvider({ connection: databaseUrl ?? 'postgres://unused' })
  const db = provider.db

  beforeAll(async () => {
    await db.transaction(async (transaction) => {
      await transaction.execute(sql`set local session_replication_role = replica`)
      const run = (id: string, status: string, days: number | null) =>
        transaction.execute(sql`
          insert into contractor_assistant_questions
            (id, company_id, asked_by_user_id, membership_id, text, normalized_text, tokens, signature, status, handled_at, created_at, answer_text, answered_by_user_id, answered_at)
          values (${id}, ${companyId}, ${crypto.randomUUID()}, ${crypto.randomUUID()}, 'texto', 'texto', array['texto'], 'texto', ${status},
            ${days === null ? null : sql`now() - make_interval(days => ${days}::integer)`}, now() - interval '400 days',
            case when ${status} = 'answered' then 'resposta' end,
            case when ${status} = 'answered' then ${crypto.randomUUID()}::uuid end,
            case when ${status} = 'answered' then now() - make_interval(days => ${days ?? 0}::integer) end)
        `)
      await run(ids.answeredOld, 'answered', 181)
      await run(ids.dismissedOld, 'dismissed', 200)
      await run(ids.handledRecent, 'automated', 179)
      await run(ids.pendingOld, 'pending', null)
    })
  })

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await transaction.execute(sql`set local session_replication_role = replica`)
      await transaction.execute(
        sql`delete from contractor_assistant_questions where company_id = ${companyId}`,
      )
    })
    await provider.close()
  })

  test('apaga só a tratada há mais de 180 dias e deixa a pendente e a recente', async () => {
    const routine = createContractorAssistantQuestionPurgeRoutine({
      logger: SILENT_LOGGER as never,
      now: () => new Date(),
      purge: createDrizzlePurgeHandledContractorAssistantQuestions(db),
    })
    const result = await routine.run(CONTEXT)
    expect(result.outcome).toBe('succeeded')
    const remaining = await db.execute(sql`
      select id from contractor_assistant_questions where company_id = ${companyId} order by id
    `)
    expect(remaining.map((row) => String(row.id)).sort()).toEqual(
      [ids.handledRecent, ids.pendingOld].sort(),
    )
  })
})
