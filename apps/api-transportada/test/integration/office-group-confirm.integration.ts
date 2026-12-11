/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.6, contra Postgres real: o CICLO do grupo do escritório. A prévia sai do `createOfficeGroupPreviewUseCase`
 * (repositório de número e de pedido reais) e o `sim <código>` do `createOfficeGroupConfirmUseCase` passa pela confirmação
 * real da 144: o hash recalculado tem de bater com o congelado sem NFS-e e sem vencimento, e o claim tem de ocorrer.
 * Só os casos de uso de criar e emitir lote de CT-e são dublês (contam chamadas, com a idempotência da chave).
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq } from 'drizzle-orm'

import { runAllDatabaseMigrations } from '../../src/database/database-migration.service.js'
import { nfeParticipants, whatsAppCommandRequests } from '../../src/database/database.schema.js'
import {
  buildScenario,
  type Database,
  GROUP_JID,
  NUMBER_CTE_A,
  NUMBER_NFSE,
  NUMBER_NO_PROFILE,
  PHONE_ANA,
  PHONE_BIA,
  RECIPIENT_NFSE_TAX_ID,
  seedWorld,
} from '../fixtures/office-group-world.fixture.js'

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_355_t36_${crypto.randomUUID().replaceAll('-', '')}`
  const url = new URL(databaseUrl)
  url.pathname = `/${name}`
  url.search = ''
  try {
    // Disposable database identifiers cannot be parameterized.
    await admin.unsafe(`create database "${name}"`)
    await runAllDatabaseMigrations({ connectionString: url.toString() })
    shared = { database: createDrizzleProvider({ connection: url.toString() }), name }
  } finally {
    await admin.close({ timeout: 0 })
  }
})

afterAll(async () => {
  if (databaseUrl === undefined || shared === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  try {
    await shared.database.close()
    await admin.unsafe(`drop database if exists "${shared.name}" with (force)`)
  } finally {
    await admin.close({ timeout: 0 })
  }
})

describe('sim <código> do grupo do escritório, ciclo real (spec 355 T3.6)', () => {
  testWithPostgres(
    'prévia do grupo → sim: o hash bate, o claim ocorre e um lote nasce (com NFS-e fora e nota sem perfil na seleção)',
    async () => {
      const world = await seedWorld(requireDatabase())
      const scenario = buildScenario(requireDatabase(), world)
      const preview = await scenario.openPreview(world, PHONE_ANA)
      expect(preview.outside.nfse.map((item) => item.number)).toEqual([String(NUMBER_NFSE)])

      const [frozen] = await scenario.rows(world.companyId)
      expect(frozen).toMatchObject({
        channel: 'evolution_group',
        groupJid: GROUP_JID,
        requesterPhone: PHONE_ANA,
        status: 'previewed',
      })
      expect(frozen?.selection).not.toContain(world.documentIds.get(NUMBER_NFSE))
      const noProfile = frozen?.classification.find(
        (entry) => entry.documentId === world.documentIds.get(NUMBER_NO_PROFILE),
      )
      expect(noProfile?.classification.output).toBe('no_profile')

      const outcome = await scenario.confirm(world, preview.shortCode, PHONE_ANA)
      expect(outcome).toMatchObject({ kind: 'confirmed', requestId: preview.requestId })
      expect(scenario.batches.size).toBe(1)
      const [after] = await scenario.rows(world.companyId)
      expect(after?.status).toBe('dispatched')
      expect(after?.confirmedAt).not.toBeNull()
      expect(
        (
          await scenario.commands.listJournal({
            companyId: world.companyId,
            requestId: preview.requestId,
          })
        ).map((step) => [step.documentKind, step.status]),
      ).toEqual([['cte_batch', 'issued']])
    },
    120_000,
  )

  testWithPostgres(
    'confirmar duas vezes não cria dois lotes: o segundo sim converge, também quando simultâneo',
    async () => {
      const world = await seedWorld(requireDatabase())
      const scenario = buildScenario(requireDatabase(), world)
      const sequential = await scenario.openPreview(world, PHONE_ANA)
      expect((await scenario.confirm(world, sequential.shortCode, PHONE_ANA)).kind).toBe(
        'confirmed',
      )
      expect((await scenario.confirm(world, sequential.shortCode, PHONE_ANA)).kind).toBe(
        'already_confirmed',
      )
      expect(scenario.batches.size).toBe(1)

      const second = await scenario.openPreview(world, PHONE_BIA)
      const kinds = (
        await Promise.all([
          scenario.confirm(world, second.shortCode, PHONE_BIA),
          scenario.confirm(world, second.shortCode, PHONE_BIA),
        ])
      ).map((outcome) => outcome.kind)
      expect(kinds.filter((kind) => kind === 'confirmed')).toHaveLength(1)
      expect(['already_confirmed', 'in_progress']).toContain(
        kinds.find((kind) => kind !== 'confirmed') ?? 'missing',
      )
    },
    120_000,
  )

  testWithPostgres(
    'outro telefone confirma: recusa, e o pedido segue previewed e confirmável por quem pediu',
    async () => {
      const world = await seedWorld(requireDatabase())
      const scenario = buildScenario(requireDatabase(), world)
      const preview = await scenario.openPreview(world, PHONE_ANA)

      expect(await scenario.confirm(world, preview.shortCode, PHONE_BIA)).toEqual({
        kind: 'not_requester',
      })
      const [row] = await scenario.rows(world.companyId)
      expect(row?.status).toBe('previewed')
      expect(scenario.batches.size).toBe(0)

      expect((await scenario.confirm(world, preview.shortCode, PHONE_ANA)).kind).toBe('confirmed')
    },
    120_000,
  )

  testWithPostgres(
    'a nota CT-e vira NFS-e entre a prévia e o sim: superseded com restart, e nunca prévia meta_direct',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const scenario = buildScenario(db, world)
      const preview = await scenario.openPreview(world, PHONE_ANA)

      // O destinatário passa a ser o da NFS-e: o perfil que rege a nota muda para NFS-e.
      await db
        .update(nfeParticipants)
        .set({ taxId: RECIPIENT_NFSE_TAX_ID })
        .where(
          and(
            eq(nfeParticipants.documentId, world.documentIds.get(NUMBER_CTE_A) ?? ''),
            eq(nfeParticipants.role, 'recipient'),
          ),
        )

      expect(await scenario.confirm(world, preview.shortCode, PHONE_ANA)).toEqual({
        kind: 'changed',
      })
      const rows = await scenario.rows(world.companyId)
      expect(rows.map((row) => [row.channel, row.status])).toEqual([
        ['evolution_group', 'superseded'],
      ])
      expect(scenario.batches.size).toBe(0)
    },
    120_000,
  )

  testWithPostgres(
    'prévia vencida e responsável trocado: expired e responsible_changed, sem emitir',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const scenario = buildScenario(db, world)
      const expired = await scenario.openPreview(world, PHONE_ANA)
      await db
        .update(whatsAppCommandRequests)
        .set({
          createdAt: new Date(Date.now() - 2 * 60 * 60_000),
          expiresAt: new Date(Date.now() - 60 * 60_000),
        })
        .where(eq(whatsAppCommandRequests.id, expired.requestId))
      expect(await scenario.confirm(world, expired.shortCode, PHONE_ANA)).toEqual({
        kind: 'expired',
      })

      const fresh = await scenario.openPreview(world, PHONE_BIA)
      scenario.setResponsible(world.otherUserId)
      expect(await scenario.confirm(world, fresh.shortCode, PHONE_BIA)).toEqual({
        kind: 'responsible_changed',
      })
      expect(scenario.batches.size).toBe(0)
    },
    120_000,
  )
})

function requireDatabase(): Database {
  if (shared === undefined) throw new Error('A PostgreSQL test URL is required')
  return shared.database.db
}
