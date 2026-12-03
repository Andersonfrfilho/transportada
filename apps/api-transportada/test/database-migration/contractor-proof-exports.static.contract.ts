/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T1.4: o pedido de PDF de comprovantes do portal e o outbox dele entram aditivos. O rollback recusa rodar com
 * pedido em andamento e tira a linha do diário.
 */
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { listMigrationDirectories, migrationsDirectory } from './support.js'

const MIGRATION_SUFFIX = '_contractor_proof_exports'
const POSTGRES_IDENTIFIER_LIMIT = 63

async function readMigration(file: string): Promise<string> {
  const directory = (await listMigrationDirectories()).find((name) =>
    name.endsWith(MIGRATION_SUFFIX),
  )
  if (directory === undefined) throw new Error('contractor_proof_exports migration is required')
  return Bun.file(join(migrationsDirectory.pathname, directory, file)).text()
}

function withoutComments(sqlText: string): string {
  return sqlText.replaceAll(/^--.*$/gmu, '')
}

describe('o pedido de PDF de comprovantes entra aditivo (spec 354)', () => {
  test('cria só as duas tabelas, sem ENUM nativo e sem tocar em tabela existente', async () => {
    const text = withoutComments(await readMigration('migration.sql'))
    const created = [...text.matchAll(/CREATE TABLE "([^"]+)"/gu)].map((match) => match[1])
    expect(created.sort()).toEqual(['contractor_proof_export_outbox', 'contractor_proof_exports'])
    expect(text).not.toMatch(/\bDROP\b/u)
    expect(text).not.toMatch(/CREATE TYPE/u)
    const altered = new Set(
      [...text.matchAll(/ALTER TABLE "([^"]+)"/gu)].map((match) => match[1] ?? ''),
    )
    expect([...altered].sort()).toEqual([
      'contractor_proof_export_outbox',
      'contractor_proof_exports',
    ])
  })

  test('a chave de idempotência só vale para os estados ativos', async () => {
    const text = await readMigration('migration.sql')
    expect(text).toContain(
      `CREATE UNIQUE INDEX "contractor_proof_exports_active_idempotency_idx" ON "contractor_proof_exports" ("company_id","idempotency_key") WHERE "status" in ('pending', 'generating', 'ready')`,
    )
  })

  test('nenhum nome de constraint ou índice passa do limite de 63 caracteres do Postgres', async () => {
    const text = await readMigration('migration.sql')
    const names = [...text.matchAll(/(?:CONSTRAINT|INDEX) "([^"]+)"/gu)].map(
      (match) => match[1] ?? '',
    )
    expect(names.length).toBeGreaterThan(10)
    for (const name of names) expect(name.length).toBeLessThanOrEqual(POSTGRES_IDENTIFIER_LIMIT)
  })

  test('o rollback recusa pedido em andamento, derruba o outbox antes e tira a linha do diário', async () => {
    const text = withoutComments(await readMigration('rollback.sql'))
    expect(text).toContain(`"status" IN ('pending', 'generating')`)
    expect(text).toContain('RAISE EXCEPTION')
    expect(text.indexOf('DROP TABLE "contractor_proof_export_outbox"')).toBeGreaterThan(-1)
    expect(text.indexOf('DROP TABLE "contractor_proof_export_outbox"')).toBeLessThan(
      text.indexOf('DROP TABLE "contractor_proof_exports"'),
    )
    expect(text).toContain('"name" = \'20261203161321_contractor_proof_exports\'')
    expect(text).toContain('deleted_migrations <> 1')
  })
})
