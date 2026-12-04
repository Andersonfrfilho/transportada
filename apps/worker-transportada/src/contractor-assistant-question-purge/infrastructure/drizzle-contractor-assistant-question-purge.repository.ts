/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import type { PurgeHandledContractorAssistantQuestions } from '../application/contractor-assistant-question-purge.port.js'

export type ContractorAssistantQuestionPurgeDatabase = ReturnType<
  typeof createDrizzleProvider
>['db']

/**
 * Só apaga o que foi tratado (`handled_at` preenchido e status fora de `pending`) antes do corte; `skip locked` para não
 * esperar a linha que a API está tratando agora. A varredura é da instalação: não há tenant numa rotina agendada.
 */
export function createDrizzlePurgeHandledContractorAssistantQuestions(
  database: ContractorAssistantQuestionPurgeDatabase,
): PurgeHandledContractorAssistantQuestions {
  return async ({ before, limit }) => {
    const deleted = await database.execute(sql`
      delete from contractor_assistant_questions
      where id in (
        select id from contractor_assistant_questions
        where status <> 'pending'
          and handled_at is not null
          and handled_at < ${before.toISOString()}::timestamptz
        order by handled_at
        limit ${limit}::integer
        for update skip locked
      )
      returning 1
    `)
    return deleted.length
  }
}
