/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T1.5 (ADR-0119) contra o Postgres de verdade: o pedido e o outbox nascem na mesma transação, o pedido repetido
 * não duplica (nem sob concorrência), o pedido de outro usuário ou empresa não é visível e o reprocesso só recria
 * `failed`/`expired`, com auditoria por item.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq } from 'drizzle-orm'

import type { RequestContractorProofExportRecordParams } from '../../src/contractor-portal/application/contractor-proof-export.types.js'
import { ContractorProofExportInFlightLimitError } from '../../src/contractor-portal/domain/contractor-portal.error.js'
import { DrizzleContractorProofExportRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-proof-export.repository.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  auditLogs,
  companies,
  contractorPortalBindings,
  contractorProofExportOutbox,
  contractorProofExports,
  contractors,
  identityUsers,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import { identityUserProfiles } from '../../src/database/identity-user-profile.schema.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const NOW = new Date('2026-12-03T12:00:00.000Z')
const FILTER = { from: '2026-11-01T03:00:00.000Z', until: '2026-12-01T03:00:00.000Z' }

type World = {
  readonly companyId: string
  readonly membershipId: string
  readonly otherCompanyId: string
  readonly otherMembershipId: string
  readonly otherUserId: string
  readonly repository: DrizzleContractorProofExportRepository
  readonly userId: string
}

let sequence = 0

async function seedUser(
  database: TestDatabase,
  companyId: string,
): Promise<{ readonly membershipId: string; readonly userId: string }> {
  sequence += 1
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db.insert(identityUserProfiles).values({
    contactAddress: `user${sequence}@example.com`,
    contactChannel: 'email',
    name: 'Usuário Teste',
    userId,
    username: `u${sequence}${userId.slice(0, 8)}`,
  })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: membershipId, status: 'active', userId })
  return { membershipId, userId }
}

async function seedWorld(database: TestDatabase): Promise<World> {
  const companyId = crypto.randomUUID()
  const otherCompanyId = crypto.randomUUID()
  await database.db.insert(companies).values([
    { id: companyId, status: 'active' },
    { id: otherCompanyId, status: 'active' },
  ])
  const owner = await seedUser(database, companyId)
  const other = await seedUser(database, otherCompanyId)
  return {
    companyId,
    membershipId: owner.membershipId,
    otherCompanyId,
    otherMembershipId: other.membershipId,
    otherUserId: other.userId,
    repository: new DrizzleContractorProofExportRepository(database.db),
    userId: owner.userId,
  }
}

function requestParams(
  world: World,
  overrides: Partial<RequestContractorProofExportRecordParams> = {},
): RequestContractorProofExportRecordParams {
  return {
    companyId: world.companyId,
    correlationId: 'corr-354',
    filter: FILTER,
    idempotencyKey: 'a'.repeat(64),
    membershipId: world.membershipId,
    newId: crypto.randomUUID(),
    now: NOW,
    proofCount: 3,
    scopeSignature: 'b'.repeat(64),
    scopeTaxIds: ['12345678000199'],
    userId: world.userId,
    ...overrides,
  }
}

async function failExport(database: TestDatabase, exportId: string): Promise<void> {
  await database.db
    .update(contractorProofExports)
    .set({ attempt: 5, failureCode: 'STORAGE_UNAVAILABLE', status: 'failed' })
    .where(eq(contractorProofExports.id, exportId))
}

async function outboxRows(database: TestDatabase, exportId: string) {
  return database.db
    .select()
    .from(contractorProofExportOutbox)
    .where(eq(contractorProofExportOutbox.exportId, exportId))
}

describe('o pedido de PDF de comprovantes contra Postgres (spec 354 T1.5)', () => {
  testWithPostgres('pedido e outbox nascem juntos e o outbox leva só referência', async () => {
    const database = requireDatabase()
    const world = await seedWorld(database)

    const { created, record } = await world.repository.request(requestParams(world))

    expect(created).toBe(true)
    expect(record.status).toBe('pending')
    const rows = await outboxRows(database, record.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.publishedAt).toBeNull()
    expect(rows[0]?.payload).toEqual({ companyId: world.companyId, exportId: record.id })
  })

  testWithPostgres('o pedido repetido devolve o existente, também sob concorrência', async () => {
    const database = requireDatabase()
    const world = await seedWorld(database)

    const results = await Promise.all(
      Array.from({ length: 5 }, () => world.repository.request(requestParams(world))),
    )

    expect(results.filter((result) => result.created)).toHaveLength(1)
    expect(new Set(results.map((result) => result.record.id)).size).toBe(1)
    const stored = await database.db
      .select()
      .from(contractorProofExports)
      .where(eq(contractorProofExports.companyId, world.companyId))
    expect(stored).toHaveLength(1)
    expect(await outboxRows(database, stored[0]?.id ?? '')).toHaveLength(1)
  })

  testWithPostgres('só o pedido do dono, na própria empresa, é visível ao portal', async () => {
    const database = requireDatabase()
    const world = await seedWorld(database)
    const { record } = await world.repository.request(requestParams(world))

    const own = await world.repository.findForUser({
      companyId: world.companyId,
      id: record.id,
      userId: world.userId,
    })
    const otherUser = await world.repository.findForUser({
      companyId: world.companyId,
      id: record.id,
      userId: world.otherUserId,
    })
    const otherCompany = await world.repository.findForUser({
      companyId: world.otherCompanyId,
      id: record.id,
      userId: world.userId,
    })
    const listed = await world.repository.listForUser({
      companyId: world.companyId,
      limit: 20,
      userId: world.otherUserId,
    })

    expect(own?.id).toBe(record.id)
    expect(otherUser).toBeNull()
    expect(otherCompany).toBeNull()
    expect(listed).toEqual([])
  })

  testWithPostgres(
    'no máximo 3 pedidos em andamento por usuário: o 4º é 429 e não grava; repetido e outro usuário seguem (T5.2 B5)',
    async () => {
      const database = requireDatabase()
      const world = await seedWorld(database)
      const keyOf = (letter: string) => letter.repeat(64)
      const created = []
      for (const letter of ['1', '2', '3']) {
        created.push(
          await world.repository.request(requestParams(world, { idempotencyKey: keyOf(letter) })),
        )
      }

      const blocked = world.repository.request(requestParams(world, { idempotencyKey: keyOf('4') }))
      await expect(blocked).rejects.toBeInstanceOf(ContractorProofExportInFlightLimitError)
      const stored = await database.db
        .select()
        .from(contractorProofExports)
        .where(eq(contractorProofExports.companyId, world.companyId))
      expect(stored).toHaveLength(3)

      const repeated = await world.repository.request(
        requestParams(world, { idempotencyKey: keyOf('1') }),
      )
      expect(repeated.created).toBe(false)
      expect(repeated.record.id).toBe(created[0]?.record.id ?? '')

      const colleague = await seedUser(database, world.companyId)
      await world.repository.request(
        requestParams(world, {
          idempotencyKey: keyOf('5'),
          membershipId: colleague.membershipId,
          userId: colleague.userId,
        }),
      )

      await failExport(database, created[0]?.record.id ?? '')
      const afterFailure = await world.repository.request(
        requestParams(world, { idempotencyKey: keyOf('4') }),
      )
      expect(afterFailure.created).toBe(true)
    },
  )

  testWithPostgres('pedido falho libera a chave: o pedido seguinte cria um novo', async () => {
    const database = requireDatabase()
    const world = await seedWorld(database)
    const first = await world.repository.request(requestParams(world))
    await failExport(database, first.record.id)

    const second = await world.repository.request(requestParams(world))

    expect(second.created).toBe(true)
    expect(second.record.id).not.toBe(first.record.id)
  })

  testWithPostgres(
    'o reprocesso em massa recria só failed/expired e audita cada item',
    async () => {
      const database = requireDatabase()
      const world = await seedWorld(database)
      const failed = await world.repository.request(
        requestParams(world, { idempotencyKey: '1'.repeat(64) }),
      )
      const pending = await world.repository.request(
        requestParams(world, { idempotencyKey: '2'.repeat(64) }),
      )
      const foreign = await world.repository.request(
        requestParams(world, {
          companyId: world.otherCompanyId,
          idempotencyKey: '3'.repeat(64),
          membershipId: world.otherMembershipId,
          userId: world.otherUserId,
        }),
      )
      await failExport(database, failed.record.id)
      const missingId = crypto.randomUUID()

      const items = await world.repository.retryMany({
        actorUserId: world.userId,
        companyId: world.companyId,
        correlationId: 'corr-bulk',
        ids: [failed.record.id, pending.record.id, foreign.record.id, missingId],
        newIds: [
          crypto.randomUUID(),
          crypto.randomUUID(),
          crypto.randomUUID(),
          crypto.randomUUID(),
        ],
        now: NOW,
      })

      expect(items.map((item) => item.outcome)).toEqual([
        'requeued',
        'not_retryable',
        'not_found',
        'not_found',
      ])
      const requeuedId = items[0]?.newId ?? ''
      expect(await outboxRows(database, requeuedId)).toHaveLength(1)
      const audits = await database.db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.companyId, world.companyId),
            eq(auditLogs.entityType, 'contractor_proof_export'),
          ),
        )
      expect(audits).toHaveLength(1)
      expect(audits[0]).toMatchObject({
        action: 'contractor_proof_export.retry.bulk',
        actorUserId: world.userId,
        entityId: failed.record.id,
        targetId: requeuedId,
      })
      const foreignStored = await database.db
        .select()
        .from(contractorProofExports)
        .where(eq(contractorProofExports.companyId, world.otherCompanyId))
      expect(foreignStored).toHaveLength(1)
    },
  )

  testWithPostgres(
    'a lista da equipe pagina no servidor, filtra por situação e devolve o total',
    async () => {
      const database = requireDatabase()
      const world = await seedWorld(database)
      for (let index = 0; index < 3; index += 1) {
        await world.repository.request(
          requestParams(world, {
            idempotencyKey: String(index).repeat(64),
            now: new Date(NOW.getTime() + index),
          }),
        )
      }
      const pending = await world.repository.listForCompany({
        companyId: world.companyId,
        from: undefined,
        page: 1,
        perPage: 2,
        search: undefined,
        status: 'pending',
        until: undefined,
      })
      const second = await world.repository.listForCompany({
        companyId: world.companyId,
        from: undefined,
        page: 2,
        perPage: 2,
        search: undefined,
        status: undefined,
        until: undefined,
      })
      const failed = await world.repository.listForCompany({
        companyId: world.companyId,
        from: undefined,
        page: 1,
        perPage: 2,
        search: undefined,
        status: 'failed',
        until: undefined,
      })

      expect(pending.total).toBe(3)
      expect(pending.rows).toHaveLength(2)
      expect(second.rows).toHaveLength(1)
      expect(failed).toEqual({ rows: [], total: 0 })
    },
  )

  testWithPostgres(
    'a busca da equipe acha por nome do cliente ou de quem pediu, escapa curinga e fica na empresa',
    async () => {
      const database = requireDatabase()
      const world = await seedWorld(database)
      await database.db
        .update(identityUserProfiles)
        .set({ name: 'Marina Souza' })
        .where(eq(identityUserProfiles.userId, world.userId))
      const [contractor] = await database.db
        .insert(contractors)
        .values({
          companyId: world.companyId,
          displayName: 'Distribuidora Aurora',
          taxId: '11222333000181',
        })
        .returning({ id: contractors.id })
      await database.db.insert(contractorPortalBindings).values({
        companyId: world.companyId,
        contractorId: contractor?.id ?? '',
        membershipId: world.membershipId,
      })
      await world.repository.request(requestParams(world))
      await world.repository.request(
        requestParams(world, {
          companyId: world.otherCompanyId,
          membershipId: world.otherMembershipId,
          userId: world.otherUserId,
        }),
      )
      const search = (value: string | undefined) =>
        world.repository.listForCompany({
          companyId: world.companyId,
          from: undefined,
          page: 1,
          perPage: 10,
          search: value,
          status: undefined,
          until: undefined,
        })

      const byContractor = await search('aurora')
      const byRequester = await search('MARINA')
      const none = await search('zzz')
      const wildcard = await search('%')

      expect(byContractor.total).toBe(1)
      expect(byContractor.rows[0]).toMatchObject({
        contractorNames: 'Distribuidora Aurora',
        requesterName: 'Marina Souza',
      })
      expect(byRequester.total).toBe(1)
      expect(none).toEqual({ rows: [], total: 0 })
      expect(wildcard.total).toBe(0)
      expect((await search(undefined)).total).toBe(1)
    },
  )
})

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

function requireDatabase(): TestDatabase {
  if (shared === undefined) throw new Error('A PostgreSQL test URL is required')
  return shared.database
}

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_354_${crypto.randomUUID().replaceAll('-', '')}`
  const url = new URL(databaseUrl)
  url.pathname = `/${name}`
  url.search = ''
  try {
    // Disposable database identifiers cannot be parameterized.
    await admin.unsafe(`create database "${name}"`)
    await runDatabaseMigrations({ connectionString: url.toString() })
    shared = { database: createDrizzleProvider({ connection: url.toString() }), name }
  } finally {
    await admin.close({ timeout: 0 })
  }
}, 120_000)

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
