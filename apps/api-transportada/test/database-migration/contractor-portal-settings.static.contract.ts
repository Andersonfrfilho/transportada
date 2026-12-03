/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T3.1: a configuração do portal do contratante entra aditiva (uma tabela, sem ENUM nativo, prazo de
 * inativo limitado por CHECK) e o rollback tira a linha do diário.
 */
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { listMigrationDirectories, migrationsDirectory } from './support.js'

const MIGRATION_SUFFIX = '_contractor_portal_settings'
const POSTGRES_IDENTIFIER_LIMIT = 63

async function readMigration(file: string): Promise<string> {
  const directory = (await listMigrationDirectories()).find((name) =>
    name.endsWith(MIGRATION_SUFFIX),
  )
  if (directory === undefined) throw new Error('contractor_portal_settings migration is required')
  return Bun.file(join(migrationsDirectory.pathname, directory, file)).text()
}

function withoutComments(sqlText: string): string {
  return sqlText.replaceAll(/^--(?!>).*$/gmu, '')
}

describe('a configuração do portal do contratante entra aditiva (spec 354)', () => {
  test('cria só a tabela da configuração, desligada por padrão, sem ENUM nem DROP', async () => {
    const text = withoutComments(await readMigration('migration.sql'))
    const created = [...text.matchAll(/CREATE TABLE "([^"]+)"/gu)].map((match) => match[1])
    expect(created).toEqual(['company_contractor_portal_settings'])
    expect(text).not.toMatch(/\bDROP\b|CREATE TYPE/u)
    for (const column of [
      'assistant_enabled',
      'recommendations_enabled',
      'coverage_cities_enabled',
    ]) {
      expect(text).toContain(`"${column}" boolean DEFAULT false NOT NULL`)
    }
    expect(text).toContain('"inactive_recipient_days" integer DEFAULT 30 NOT NULL')
    expect(text).toContain('CHECK ("inactive_recipient_days" between 1 and 365)')
  })

  test('nenhum nome de constraint passa do limite de 63 caracteres do Postgres', async () => {
    const text = await readMigration('migration.sql')
    const names = [...text.matchAll(/CONSTRAINT "([^"]+)"/gu)].map((match) => match[1] ?? '')
    expect(names.length).toBeGreaterThan(1)
    for (const name of names) expect(name.length).toBeLessThanOrEqual(POSTGRES_IDENTIFIER_LIMIT)
  })

  test('o rollback derruba a tabela e tira a linha do diário com guarda de contagem', async () => {
    const text = withoutComments(await readMigration('rollback.sql'))
    expect(text).toContain('DROP TABLE "company_contractor_portal_settings"')
    expect(text).toContain('"name" = \'20261203174323_contractor_portal_settings\'')
    expect(text).toContain('deleted_migrations <> 1')
  })
})
