/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T5.2 B1: a migration que tira o recorte "all" do pedido de PDF do portal sai primeiro no rollback (ordem
 * inversa) e só se ainda estiver no journal, então chamar de novo não faz nada.
 */
import type { SQL } from 'bun'
import { join } from 'node:path'

import { rollbackOfficeWhatsappGroupsIfApplied } from './office-whatsapp-groups.assertion.js'
import { migrationsDirectory, readMigrationNames } from './support.js'

export const CONTRACTOR_PROOF_EXPORT_SCOPE_MIGRATION_SUFFIX =
  '_contractor_proof_export_scope_bound_only'

export async function rollbackContractorProofExportScopeIfApplied(
  database: SQL,
  directories: readonly string[],
): Promise<void> {
  await rollbackOfficeWhatsappGroupsIfApplied(database, directories)
  const directory = directories.find((name) =>
    name.endsWith(CONTRACTOR_PROOF_EXPORT_SCOPE_MIGRATION_SUFFIX),
  )
  if (directory === undefined) return
  if (!(await readMigrationNames(database)).includes(directory)) return

  await database.unsafe(
    await Bun.file(join(migrationsDirectory.pathname, directory, 'rollback.sql')).text(),
  )
}
