/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.3: a fila de perguntas do assistente do portal entra aditiva (uma tabela, sem ENUM nativo, estado por
 * CHECK, deduplicação das pendentes por índice único parcial) e o rollback tira a linha do diário.
 */
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { listMigrationDirectories, migrationsDirectory } from './support.js'

const MIGRATION_SUFFIX = '_contractor_assistant_questions'
const POSTGRES_IDENTIFIER_LIMIT = 63

async function readMigration(file: string): Promise<string> {
  const directory = (await listMigrationDirectories()).find((name) =>
    name.endsWith(MIGRATION_SUFFIX),
  )
  if (directory === undefined)
    throw new Error('contractor_assistant_questions migration is required')
  return Bun.file(join(migrationsDirectory.pathname, directory, file)).text()
}

function withoutComments(sqlText: string): string {
  return sqlText.replaceAll(/^--(?!>).*$/gmu, '')
}

describe('a fila de perguntas do assistente entra aditiva (spec 354 T4.3)', () => {
  test('cria só a tabela da fila, sem ENUM nem DROP, com estado fechado por CHECK', async () => {
    const text = withoutComments(await readMigration('migration.sql'))
    const created = [...text.matchAll(/CREATE TABLE "([^"]+)"/gu)].map((match) => match[1])
    expect(created).toEqual(['contractor_assistant_questions'])
    expect(text).not.toMatch(/\bDROP\b|CREATE TYPE/u)
    expect(text).toContain('"text" varchar(300) NOT NULL')
    expect(text).toContain('"answer_text" varchar(2000)')
    expect(text).toContain(`CHECK ("status" in ('answered', 'automated', 'dismissed', 'pending'))`)
  })

  test('duas pendentes iguais do mesmo usuário são barradas pelo índice único parcial', async () => {
    const text = withoutComments(await readMigration('migration.sql'))
    expect(text).toContain(
      `CREATE UNIQUE INDEX "contractor_assistant_questions_pending_dedup_idx" ON "contractor_assistant_questions" ("company_id","asked_by_user_id","normalized_text") WHERE "status" = 'pending'`,
    )
  })

  test('nenhum nome de constraint passa do limite de 63 caracteres do Postgres', async () => {
    const text = await readMigration('migration.sql')
    const names = [...text.matchAll(/(?:CONSTRAINT|INDEX) "([^"]+)"/gu)].map(
      (match) => match[1] ?? '',
    )
    expect(names.length).toBeGreaterThan(1)
    for (const name of names) expect(name.length).toBeLessThanOrEqual(POSTGRES_IDENTIFIER_LIMIT)
  })

  test('o rollback derruba a tabela e tira a linha do diário com guarda de contagem', async () => {
    const text = withoutComments(await readMigration('rollback.sql'))
    expect(text).toContain('DROP TABLE "contractor_assistant_questions"')
    expect(text).toContain('"name" = \'20261203202840_contractor_assistant_questions\'')
    expect(text).toContain('deleted_migrations <> 1')
  })
})
