/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 339 T4: a migration da rotina `pickup-request.notify` amplia as mesmas CHECK de `job` que as anteriores
 * restauram no rollback delas; ela sai primeiro (ordem inversa), senão a CHECK antiga recusaria a linha do relógio.
 * Só desfaz se ainda estiver no journal, então chamar de novo não faz nada.
 */
import type { SQL } from 'bun'
import { join } from 'node:path'

import { rollbackContractorAssistantQuestionPurgeJobIfApplied } from './contractor-assistant-question-purge-job-rollback.assertion.js'
import { migrationsDirectory, readMigrationNames } from './support.js'

const MIGRATION_SUFFIX = '_pickup_request_notifications'

export async function rollbackPickupRequestNotificationsIfApplied(
  database: SQL,
  directories: readonly string[],
): Promise<void> {
  await rollbackContractorAssistantQuestionPurgeJobIfApplied(database, directories)
  const directory = directories.find((name) => name.endsWith(MIGRATION_SUFFIX))
  if (directory === undefined) return
  if (!(await readMigrationNames(database)).includes(directory)) return

  await database.unsafe(
    await Bun.file(join(migrationsDirectory.pathname, directory, 'rollback.sql')).text(),
  )
}
