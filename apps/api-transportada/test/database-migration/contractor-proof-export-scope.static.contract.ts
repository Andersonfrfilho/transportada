/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T5.2 B1: o recorte "all" sai das CHECK do pedido de PDF (a API só grava "bound") e o rollback devolve a regra.
 */
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { CONTRACTOR_PROOF_EXPORT_SCOPE_MIGRATION_SUFFIX } from './contractor-proof-export-scope.assertion.js'
import { listMigrationDirectories, migrationsDirectory } from './support.js'

async function readMigration(file: string): Promise<string> {
  const directory = (await listMigrationDirectories()).find((name) =>
    name.endsWith(CONTRACTOR_PROOF_EXPORT_SCOPE_MIGRATION_SUFFIX),
  )
  if (directory === undefined)
    throw new Error('contractor_proof_export_scope migration is required')
  return Bun.file(join(migrationsDirectory.pathname, directory, file)).text()
}

describe('o pedido de PDF do portal só aceita recorte vinculado (spec 354 T5.2 B1)', () => {
  test('as CHECK exigem "bound" e ao menos um documento, sem apagar dado', async () => {
    const text = await readMigration('migration.sql')
    expect(text).toContain('CHECK ("scope_kind" in (\'bound\'))')
    expect(text).toContain('CHECK (cardinality("scope_tax_ids") > 0)')
    expect(text).not.toMatch(/\bDELETE\b|DROP TABLE|DROP COLUMN/u)
  })

  test('o rollback devolve as CHECK antigas e tira a linha do diário com guarda de contagem', async () => {
    const text = await readMigration('rollback.sql')
    expect(text).toContain("CHECK (\"scope_kind\" in ('all', 'bound'))")
    expect(text).toContain('deleted_migrations <> 1')
  })
})
