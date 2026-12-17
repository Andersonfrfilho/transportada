/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T1: o grupo de WhatsApp do escritório e o canal de grupo no pedido da 144. A tabela nova recusa grupo sem forma
 * de `@g.us`, o mesmo grupo duas vezes na empresa e responsável sem membership da empresa; o pedido ganha colunas só
 * anuláveis (linha antiga segue válida), recusa canal/telefone/oferta fora da regra, exige grupo e telefone no canal
 * `evolution_group` e só barra código curto repetido entre pedidos abertos. O rollback recusa com dado gravado e, sem ele,
 * desfaz; chamar de novo depois de desfeito não faz nada.
 */
import { join } from 'node:path'

import type { SQL } from 'bun'
import { expect } from 'bun:test'

import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import { CHECK_VIOLATION, UNIQUE_VIOLATION } from './business-calendar-constraints.assertion.js'
import { expectQueryToFail, migrationsDirectory, readMigrationNames } from './support.js'

export const OFFICE_WHATSAPP_GROUPS_MIGRATION_SUFFIX = '_office_whatsapp_groups'
const FOREIGN_KEY_VIOLATION = '23503'
const GROUP_JID = '120363000000000011@g.us'
const OTHER_GROUP_JID = '120363000000000012@g.us'
const PHONE = '5516999990011'
const NEW_COLUMNS = [
  'channel',
  'group_jid',
  'requester_phone',
  'short_code',
  'billing_offer_status',
  'billing_offer_expires_at',
] as const

export type OfficeWhatsappGroupsProbe = Readonly<{
  companyId: string
  connectionString: string
  database: SQL
  directories: readonly string[]
  userId: string
}>

/** O rollback mais novo da cadeia: sai primeiro, só se ainda estiver no journal. */
export async function rollbackOfficeWhatsappGroupsIfApplied(
  database: SQL,
  directories: readonly string[],
): Promise<void> {
  const directory = directories.find((name) =>
    name.endsWith(OFFICE_WHATSAPP_GROUPS_MIGRATION_SUFFIX),
  )
  if (directory === undefined) return
  if (!(await readMigrationNames(database)).includes(directory)) return

  await database.unsafe(
    await Bun.file(join(migrationsDirectory.pathname, directory, 'rollback.sql')).text(),
  )
}

async function tableExists(database: SQL): Promise<boolean> {
  const rows = (await database`
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'office_whatsapp_groups'
  `) as unknown[]
  return rows.length === 1
}

async function readNewColumns(
  database: SQL,
): Promise<readonly { name: string; nullable: string }[]> {
  const rows = (await database`
    select column_name as name, is_nullable as nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'whatsapp_command_requests'
      and column_name in ${database(NEW_COLUMNS)}
    order by column_name
  `) as { name: string; nullable: string }[]
  return rows
}

async function runRollback(database: SQL, rollback: string): Promise<Error | undefined> {
  const reserved = await database.reserve()
  try {
    await reserved.unsafe(rollback)
    return undefined
  } catch (error) {
    await reserved.unsafe('ROLLBACK')
    return error as Error
  } finally {
    reserved.release()
  }
}

type RequestInsert = Readonly<{
  billingOfferExpiresAt?: string
  billingOfferStatus?: string
  channel?: string
  groupJid?: string
  phone?: string
  shortCode?: string
  status?: string
}>

export async function assertOfficeWhatsappGroups(probe: OfficeWhatsappGroupsProbe): Promise<void> {
  const { companyId, connectionString, database, userId } = probe
  const directory = probe.directories.find((name) =>
    name.endsWith(OFFICE_WHATSAPP_GROUPS_MIGRATION_SUFFIX),
  )
  if (directory === undefined) throw new Error('office_whatsapp_groups migration is required')
  const rollback = await Bun.file(
    join(migrationsDirectory.pathname, directory, 'rollback.sql'),
  ).text()

  const [membership] = (await database`
    select id from user_company_memberships where user_id = ${userId} and company_id = ${companyId}
  `) as { id: string }[]
  if (membership === undefined) throw new Error('membership fixture is required')
  const otherCompanyId = crypto.randomUUID()
  await database`insert into companies (id, status) values (${otherCompanyId}, 'active')`

  const insertGroup = (
    jid: string,
    overrides: { company?: string; responsible?: string } = {},
  ) => database`
    insert into office_whatsapp_groups (company_id, group_jid, group_name, responsible_user_id, created_by_user_id)
    values (${overrides.company ?? companyId}, ${jid}, 'Escritório', ${overrides.responsible ?? userId}, ${userId})
  `
  const insertRequest = (values: RequestInsert = {}) => database`
    insert into whatsapp_command_requests
      (company_id, actor_user_id, membership_id, kind, selection, classification, preview_sha256, status, expires_at,
       confirmed_at, settled_at,
       channel, group_jid, requester_phone, short_code, billing_offer_status, billing_offer_expires_at)
    values (${companyId}, ${userId}, ${membership.id}, 'document_issuance', '[]'::jsonb, '[]'::jsonb,
      ${'a'.repeat(64)}, ${values.status ?? 'previewed'}, now() + interval '1 hour', now(), now(),
      ${values.channel ?? 'meta_direct'}, ${values.groupJid ?? null}, ${values.phone ?? null},
      ${values.shortCode ?? null}, ${values.billingOfferStatus ?? null}, ${values.billingOfferExpiresAt ?? null})
  `

  // office_whatsapp_groups: padrão ligado, forma do `@g.us`, único por empresa, responsável da própria empresa.
  await insertGroup(GROUP_JID)
  const [group] = (await database`
    select enabled, group_name from office_whatsapp_groups where group_jid = ${GROUP_JID}
  `) as { enabled: boolean; group_name: string }[]
  expect(group).toEqual({ enabled: true, group_name: 'Escritório' })
  await expectQueryToFail(insertGroup('5516999990011'), CHECK_VIOLATION)
  await expectQueryToFail(insertGroup('abc@g.us'), CHECK_VIOLATION)
  await expectQueryToFail(insertGroup(GROUP_JID), UNIQUE_VIOLATION)
  await expectQueryToFail(
    insertGroup(OTHER_GROUP_JID, { responsible: crypto.randomUUID() }),
    FOREIGN_KEY_VIOLATION,
  )
  // Membership de outra empresa não serve: o responsável precisa ser da empresa do grupo.
  await expectQueryToFail(
    insertGroup(OTHER_GROUP_JID, { company: otherCompanyId }),
    FOREIGN_KEY_VIOLATION,
  )

  // whatsapp_command_requests: linha antiga (meta_direct, sem os campos novos) continua válida.
  await insertRequest()
  const [legacy] = (await database`
    select channel, group_jid, requester_phone, short_code, billing_offer_status
    from whatsapp_command_requests where company_id = ${companyId} and channel = 'meta_direct' and short_code is null
  `) as { channel: string; group_jid: null | string }[]
  expect(legacy?.channel).toBe('meta_direct')
  expect(legacy?.group_jid).toBeNull()

  await expectQueryToFail(insertRequest({ channel: 'sms' }), CHECK_VIOLATION)
  // evolution_group exige grupo e telefone.
  await expectQueryToFail(
    insertRequest({ channel: 'evolution_group', phone: PHONE }),
    CHECK_VIOLATION,
  )
  await expectQueryToFail(
    insertRequest({ channel: 'evolution_group', groupJid: GROUP_JID }),
    CHECK_VIOLATION,
  )
  await expectQueryToFail(insertRequest({ groupJid: 'nao-e-grupo' }), CHECK_VIOLATION)
  await expectQueryToFail(insertRequest({ phone: '123' }), CHECK_VIOLATION)
  await expectQueryToFail(insertRequest({ phone: '55169999900AB' }), CHECK_VIOLATION)
  await expectQueryToFail(insertRequest({ phone: '1'.repeat(16) }), CHECK_VIOLATION)
  await expectQueryToFail(insertRequest({ shortCode: 'ABC' }), CHECK_VIOLATION)
  await expectQueryToFail(insertRequest({ billingOfferStatus: 'maybe' }), CHECK_VIOLATION)
  await expectQueryToFail(insertRequest({ billingOfferStatus: 'offered' }), CHECK_VIOLATION)

  const group_request = { channel: 'evolution_group', groupJid: GROUP_JID, phone: PHONE } as const
  await insertRequest({ ...group_request, shortCode: 'K7Q2' })
  // O código curto é único entre abertos (prévia, em curso ou com oferta de fatura vigente)...
  await expectQueryToFail(insertRequest({ ...group_request, shortCode: 'K7Q2' }), UNIQUE_VIOLATION)
  await expectQueryToFail(
    insertRequest({ ...group_request, shortCode: 'K7Q2', status: 'confirming' }),
    UNIQUE_VIOLATION,
  )
  // ...e livre quando o pedido já encerrou sem oferta vigente ou com a oferta vencida.
  await insertRequest({ ...group_request, shortCode: 'K7Q2', status: 'expired' })
  await insertRequest({
    ...group_request,
    shortCode: 'K7Q2',
    status: 'settled',
    billingOfferStatus: 'expired',
  })
  await database`update whatsapp_command_requests set status = 'expired' where short_code = 'K7Q2' and status = 'previewed'`
  await insertRequest({
    ...group_request,
    billingOfferExpiresAt: '2099-01-01T00:00:00Z',
    billingOfferStatus: 'offered',
    shortCode: 'K7Q2',
    status: 'settled',
  })
  await expectQueryToFail(insertRequest({ ...group_request, shortCode: 'K7Q2' }), UNIQUE_VIOLATION)

  // Com dado gravado o rollback recusa e nada muda.
  expect(await runRollback(database, rollback)).toBeInstanceOf(Error)
  expect(await tableExists(database)).toBe(true)
  expect((await readNewColumns(database)).map((column) => column.name)).toEqual(
    [...NEW_COLUMNS].toSorted(),
  )

  // Colunas novas: todas anuláveis, menos `channel` (NOT NULL com padrão).
  expect(
    (await readNewColumns(database))
      .filter((column) => column.nullable === 'NO')
      .map((column) => column.name),
  ).toEqual(['channel'])

  await database`delete from whatsapp_command_requests where company_id = ${companyId}`
  await database`delete from office_whatsapp_groups where company_id = ${companyId}`
  await database.unsafe(rollback)
  expect(await tableExists(database)).toBe(false)
  expect(await readNewColumns(database)).toEqual([])
  expect(await readMigrationNames(database)).not.toContain(directory)
  // Chamar de novo depois de desfeito não faz nada.
  await rollbackOfficeWhatsappGroupsIfApplied(database, probe.directories)

  await runDatabaseMigrations({ connectionString })
  expect(await tableExists(database)).toBe(true)
  expect((await readNewColumns(database)).length).toBe(NEW_COLUMNS.length)

  await database`delete from companies where id = ${otherCompanyId}`
}
