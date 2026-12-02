/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 352 T1.2: os quatro ganhos da nota do motorista entram aditivos, com padrão 1 e faixa de 0 a 20. O rollback recusa
 * rodar com valor personalizado.
 */
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { listMigrationDirectories, migrationsDirectory } from './support.js'

const MIGRATION_SUFFIX = '_driver_score_gains'
const GAIN_COLUMNS = [
  'app_delivery_bonus_points',
  'ordered_flow_bonus_points',
  'punctual_photo_bonus_points',
  'whatsapp_punctual_photo_bonus_points',
] as const
const POSTGRES_IDENTIFIER_LIMIT = 63

async function readMigration(file: string): Promise<string> {
  const directory = (await listMigrationDirectories()).find((name) =>
    name.endsWith(MIGRATION_SUFFIX),
  )
  if (directory === undefined) throw new Error('driver_score_gains migration is required')
  return Bun.file(join(migrationsDirectory.pathname, directory, file)).text()
}

function withoutComments(sqlText: string): string {
  return sqlText.replaceAll(/^--.*$/gmu, '')
}

describe('os ganhos da nota do motorista entram aditivos (spec 352)', () => {
  test('quatro colunas com padrão 1 e um CHECK de 0 a 20 cada, só em company_delivery_proof_settings', async () => {
    const text = withoutComments(await readMigration('migration.sql'))
    for (const column of GAIN_COLUMNS) {
      expect(text).toContain(`ADD COLUMN "${column}" integer DEFAULT 1 NOT NULL`)
      expect(text).toContain(`"${column}" between 0 and 20`)
    }
    expect(text).not.toMatch(/\bDROP\b/u)
    const altered = new Set(
      [...text.matchAll(/ALTER TABLE "([^"]+)"/gu)].map((match) => match[1] ?? ''),
    )
    expect([...altered]).toEqual(['company_delivery_proof_settings'])
  })

  test('nenhum nome de constraint passa do limite de 63 caracteres do Postgres', async () => {
    const text = await readMigration('migration.sql')
    const names = [...text.matchAll(/ADD CONSTRAINT "([^"]+)"/gu)].map((match) => match[1] ?? '')
    expect(names).toHaveLength(GAIN_COLUMNS.length)
    for (const name of names) expect(name.length).toBeLessThanOrEqual(POSTGRES_IDENTIFIER_LIMIT)
  })

  test('o rollback recusa valor personalizado e tira a linha do diário', async () => {
    const text = withoutComments(await readMigration('rollback.sql'))
    for (const column of GAIN_COLUMNS) {
      expect(text).toContain(`"${column}" <> 1`)
      expect(text).toContain(`DROP COLUMN "${column}"`)
    }
    const migration = await readMigration('migration.sql')
    for (const match of migration.matchAll(/ADD CONSTRAINT "([^"]+)"/gu)) {
      expect(text).toContain(`DROP CONSTRAINT "${match[1]}"`)
    }
    expect(text).toContain('RAISE EXCEPTION')
    expect(text).toContain('"name" = \'20261202210357_driver_score_gains\'')
    expect(text).toContain('deleted_migrations <> 1')
  })
})
