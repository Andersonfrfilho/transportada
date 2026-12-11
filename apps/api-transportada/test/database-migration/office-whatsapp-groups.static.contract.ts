/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T1: a migration do grupo do escritório é aditiva (uma tabela nova e colunas anuláveis no pedido da 144,
 * sem UPDATE/DELETE/DROP) e o rollback recusa com dado gravado, desfaz na ordem inversa e tira a entrada do diário.
 */
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { OFFICE_WHATSAPP_GROUPS_MIGRATION_SUFFIX } from './office-whatsapp-groups.assertion.js'
import { listMigrationDirectories, migrationsDirectory } from './support.js'

async function readMigration(file: string): Promise<{ directory: string; text: string }> {
  const directory = (await listMigrationDirectories()).find((name) =>
    name.endsWith(OFFICE_WHATSAPP_GROUPS_MIGRATION_SUFFIX),
  )
  if (directory === undefined) throw new Error('office_whatsapp_groups migration is required')
  const text = await Bun.file(join(migrationsDirectory.pathname, directory, file)).text()
  return { directory, text }
}

function withoutComments(sqlText: string): string {
  return sqlText.replaceAll(/^--.*$/gmu, '')
}

describe('the office WhatsApp group enters additive (spec 355 T1)', () => {
  test('one new table and only nullable or defaulted columns on the command request', async () => {
    const { text } = await readMigration('migration.sql')
    const instructions = withoutComments(text)

    expect(instructions.match(/CREATE TABLE/gu)).toHaveLength(1)
    expect(instructions).toContain('CREATE TABLE "office_whatsapp_groups"')
    expect(instructions).toContain('"enabled" boolean DEFAULT true NOT NULL')
    expect(instructions).toContain('"group_jid" ~ \'^[0-9]+(-[0-9]+)?@g\\.us$\'')
    expect(instructions).toContain('UNIQUE("company_id","group_jid")')
    expect(instructions).toContain('ON DELETE RESTRICT')
    expect(instructions).toContain('"channel" text DEFAULT \'meta_direct\' NOT NULL')
    expect(instructions).toContain("\"channel\" in ('meta_direct', 'evolution_group')")
    expect(instructions).toContain(
      "\"billing_offer_status\" in ('offered', 'accepted', 'expired', 'declined')",
    )
    expect(instructions).toContain(
      'CREATE UNIQUE INDEX "whatsapp_command_requests_open_short_code_idx"',
    )
    expect(instructions).toContain('WHERE')
    expect(instructions).not.toMatch(/^(?:UPDATE|DELETE|DROP|TRUNCATE)\b/mu)
    expect(instructions).not.toMatch(/\bDROP\b/u)
    expect(instructions).not.toMatch(/ALTER COLUMN|SET NOT NULL/u)
    expect(instructions).not.toMatch(
      /^ALTER TABLE "(?!office_whatsapp_groups"|whatsapp_command_requests")/mu,
    )
  })

  test('the rollback refuses recorded data, undoes in reverse order, then the journal entry', async () => {
    const { directory, text } = await readMigration('rollback.sql')
    const order = [
      'BEGIN;',
      'RAISE EXCEPTION',
      'DROP INDEX "whatsapp_command_requests_open_short_code_idx"',
      'DROP COLUMN "channel"',
      'DROP TABLE "office_whatsapp_groups"',
      `WHERE "name" = '${directory}'`,
      'ROW_COUNT',
      'COMMIT;',
    ].map((fragment) => {
      const position = text.indexOf(fragment)
      if (position < 0) throw new Error(`Missing fragment: ${fragment}`)
      return position
    })

    expect(order).toEqual(order.toSorted((left, right) => left - right))
    expect(withoutComments(text)).not.toMatch(/\bCASCADE\b/u)
    expect(text.trimEnd()).toEndWith('COMMIT;')
  })
})
