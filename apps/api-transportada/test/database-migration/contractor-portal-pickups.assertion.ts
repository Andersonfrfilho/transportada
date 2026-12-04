/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B6: a migration da chave "Mostrar Coletas no portal" faz backfill — contratante sem nenhum pedido de
 * coleta nasce desligada, a que já pediu continua ligada, e o cadastro novo depois da migration nasce ligado. O
 * rollback tira a coluna e a linha do diário; chamar de novo depois de desfeito não faz nada.
 */
import type { SQL } from 'bun'
import { expect } from 'bun:test'
import { join } from 'node:path'

import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import { rollbackContractorProofExportScopeIfApplied } from './contractor-proof-export-scope.assertion.js'
import { migrationsDirectory, readMigrationNames } from './support.js'

const MIGRATION_SUFFIX = '_contractor_portal_pickups'
const COLUMN_NAME = 'show_pickups_in_portal'
const TAX_ID_WITH_PICKUP = '90000000000101'
const TAX_ID_WITHOUT_PICKUP = '90000000000202'
const TAX_ID_CREATED_AFTER = '90000000000303'
const ADDRESS = JSON.stringify({
  city: 'Cidade',
  cityIbgeCode: null,
  complement: null,
  district: 'Centro',
  number: '1',
  postalCode: '00000000',
  state: 'SP',
  street: 'Rua',
})

export type ContractorPortalPickupsProbe = Readonly<{
  companyId: string
  connectionString: string
  database: SQL
  directories: readonly string[]
}>

async function readRollback(directory: string): Promise<string> {
  return Bun.file(join(migrationsDirectory.pathname, directory, 'rollback.sql')).text()
}

export async function rollbackContractorPortalPickupsIfApplied(
  database: SQL,
  directories: readonly string[],
): Promise<void> {
  await rollbackContractorProofExportScopeIfApplied(database, directories)
  const directory = directories.find((name) => name.endsWith(MIGRATION_SUFFIX))
  if (directory === undefined) return
  if (!(await readMigrationNames(database)).includes(directory)) return

  await database.unsafe(await readRollback(directory))
}

async function readColumnCount(database: SQL): Promise<number> {
  const rows = (await database`
    select 1 from information_schema.columns
    where table_name = 'contractors' and column_name = ${COLUMN_NAME}
  `) as unknown[]
  return rows.length
}

async function readFlag(database: SQL, companyId: string, taxId: string): Promise<boolean> {
  const [row] = (await database`
    select show_pickups_in_portal from contractors where company_id = ${companyId} and tax_id = ${taxId}
  `) as [{ show_pickups_in_portal: boolean }]
  return row.show_pickups_in_portal
}

async function cleanUp(database: SQL, companyId: string): Promise<void> {
  await database`delete from pickup_requests where company_id = ${companyId} and idempotency_key = 'spec-354-b6-backfill'`
  await database`
    delete from contractors where company_id = ${companyId}
      and tax_id in (${TAX_ID_WITH_PICKUP}, ${TAX_ID_WITHOUT_PICKUP}, ${TAX_ID_CREATED_AFTER})
  `
}

export async function assertContractorPortalPickupsBackfill(
  probe: ContractorPortalPickupsProbe,
): Promise<void> {
  const { companyId, connectionString, database } = probe
  const directory = probe.directories.find((name) => name.endsWith(MIGRATION_SUFFIX))
  if (directory === undefined) throw new Error('Contractor portal pickups migration is required')

  await database.unsafe(await readRollback(directory))
  expect(await readColumnCount(database)).toBe(0)
  expect(await readMigrationNames(database)).not.toContain(directory)

  await cleanUp(database, companyId)
  await database`
    insert into contractors (company_id, tax_id) values
      (${companyId}, ${TAX_ID_WITH_PICKUP}), (${companyId}, ${TAX_ID_WITHOUT_PICKUP})
  `
  await database`
    insert into pickup_requests (
      company_id, contractor_id, source, kind, requester_tax_id, requester_name, origin, destination,
      window_start, window_end, cargo_description, volumes, weight_kg, idempotency_key, expires_at
    )
    select ${companyId}, id, 'portal', 'pickup', ${TAX_ID_WITH_PICKUP}, 'Quem pede',
      ${ADDRESS}::jsonb, ${ADDRESS}::jsonb, '2026-12-10', '2026-12-10', 'Carga', 1, 1,
      'spec-354-b6-backfill', now() + interval '1 day'
    from contractors where company_id = ${companyId} and tax_id = ${TAX_ID_WITH_PICKUP}
  `

  await runDatabaseMigrations({ connectionString })

  expect(await readFlag(database, companyId, TAX_ID_WITH_PICKUP)).toBe(true)
  expect(await readFlag(database, companyId, TAX_ID_WITHOUT_PICKUP)).toBe(false)

  await database`insert into contractors (company_id, tax_id) values (${companyId}, ${TAX_ID_CREATED_AFTER})`
  expect(await readFlag(database, companyId, TAX_ID_CREATED_AFTER)).toBe(true)
  await cleanUp(database, companyId)

  await rollbackContractorPortalPickupsIfApplied(database, probe.directories)
  expect(await readColumnCount(database)).toBe(0)
  await rollbackContractorPortalPickupsIfApplied(database, probe.directories)

  await runDatabaseMigrations({ connectionString })
  expect(await readColumnCount(database)).toBe(1)
}
