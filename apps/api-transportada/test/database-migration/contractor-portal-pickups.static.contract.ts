/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B6: a chave "Mostrar Coletas no portal" entra aditiva (uma coluna ligada por padrão, sem ENUM nem DROP)
 * com o backfill que desliga quem nunca teve coleta, e o rollback tira a coluna e a linha do diário.
 */
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { listMigrationDirectories, migrationsDirectory } from './support.js'

const MIGRATION_SUFFIX = '_contractor_portal_pickups'

async function readMigration(file: string): Promise<string> {
  const directory = (await listMigrationDirectories()).find((name) =>
    name.endsWith(MIGRATION_SUFFIX),
  )
  if (directory === undefined) throw new Error('contractor_portal_pickups migration is required')
  return Bun.file(join(migrationsDirectory.pathname, directory, file)).text()
}

function withoutComments(sqlText: string): string {
  return sqlText.replaceAll(/^--(?!>).*$/gmu, '')
}

describe('a chave Mostrar Coletas no portal entra aditiva e com backfill (spec 354)', () => {
  test('adiciona só a coluna, ligada por padrão, e desliga quem nunca teve coleta', async () => {
    const text = withoutComments(await readMigration('migration.sql'))
    expect(text).toContain(
      'ALTER TABLE "contractors" ADD COLUMN "show_pickups_in_portal" boolean DEFAULT true NOT NULL',
    )
    expect(text).toContain('UPDATE "contractors" SET "show_pickups_in_portal" = false')
    expect(text).toContain('NOT EXISTS (SELECT 1 FROM "pickup_requests"')
    expect(text).not.toMatch(/\bDROP\b|CREATE TYPE|\bDELETE\b/u)
  })

  test('o rollback derruba a coluna e tira a linha do diário com guarda de contagem', async () => {
    const text = withoutComments(await readMigration('rollback.sql'))
    expect(text).toContain('DROP COLUMN "show_pickups_in_portal"')
    expect(text).toContain('"name" = \'20261203224142_contractor_portal_pickups\'')
    expect(text).toContain('deleted_migrations <> 1')
  })
})
