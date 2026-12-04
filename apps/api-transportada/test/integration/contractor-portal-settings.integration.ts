/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T3.1 (B4): o que só um Postgres de verdade prova na configuração do portal do contratante. Sem linha vale
 * o padrão; o PUT cria a linha com uma auditoria com antes e depois; o mesmo valor não audita; o CHECK recusa prazo
 * fora de 1..365; duas escritas concorrentes não duplicam linha; outra empresa não lê nem escreve.
 */
import { describe, expect, test } from 'bun:test'
import { asc, eq } from 'drizzle-orm'

import { DrizzleContractorPortalSettingsRepository } from '../../src/companies/infrastructure/drizzle-contractor-portal-settings.repository.js'
import { createDatabaseProvider } from '../../src/database/database-client.service.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  auditLogs,
  companies,
  companyContractorPortalSettings,
  identityUsers,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDatabaseProvider>
type Tenant = { readonly companyId: string; readonly userId: string }

const IP_ADDRESS = '203.0.113.7'
const CHANGED_ACTION = 'company-contractor-portal.changed'
const DEFAULT_VALUES = {
  assistantEnabled: false,
  coverageCitiesEnabled: false,
  inactiveRecipientDays: 30,
  recommendationsEnabled: false,
}
const ENABLED_VALUES = {
  assistantEnabled: true,
  coverageCitiesEnabled: true,
  inactiveRecipientDays: 45,
  recommendationsEnabled: true,
}

function saveParams(tenant: Tenant, values: typeof ENABLED_VALUES, correlationId: string) {
  return {
    ...values,
    companyId: tenant.companyId,
    correlationId,
    ipAddress: IP_ADDRESS,
    userId: tenant.userId,
  }
}

function readRows(database: TestDatabase, companyId: string) {
  return database.db
    .select()
    .from(companyContractorPortalSettings)
    .where(eq(companyContractorPortalSettings.companyId, companyId))
}

function readAudits(database: TestDatabase, companyId: string) {
  return database.db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.companyId, companyId))
    .orderBy(asc(auditLogs.createdAt), asc(auditLogs.id))
}

describe('contractor portal settings repository integration (spec 354 T3.1)', () => {
  testWithPostgres('without a row the answer is the default and nothing is stored', async () => {
    await withDisposableDatabase(async (database) => {
      const tenant = await seedTenant(database)
      const repository = new DrizzleContractorPortalSettingsRepository(database.db)

      expect(await repository.find({ companyId: tenant.companyId })).toEqual({
        ...DEFAULT_VALUES,
        updatedAt: null,
      })
      expect(await readRows(database, tenant.companyId)).toEqual([])
    })
  })

  testWithPostgres(
    'the first PUT creates the row and one audit entry with before and after',
    async () => {
      await withDisposableDatabase(async (database) => {
        const tenant = await seedTenant(database)
        const repository = new DrizzleContractorPortalSettingsRepository(database.db)

        const saved = await repository.save(saveParams(tenant, ENABLED_VALUES, 'first'))

        expect(saved).toMatchObject(ENABLED_VALUES)
        expect(saved.updatedAt).toBeInstanceOf(Date)
        const [row] = await readRows(database, tenant.companyId)
        expect(row?.updatedByUserId).toBe(tenant.userId)
        const audits = await readAudits(database, tenant.companyId)
        expect(audits).toHaveLength(1)
        expect(audits[0]).toMatchObject({
          action: CHANGED_ACTION,
          actorUserId: tenant.userId,
          afterSnapshot: ENABLED_VALUES,
          beforeSnapshot: DEFAULT_VALUES,
          correlationId: 'first',
          metadata: { ipAddress: IP_ADDRESS },
        })
      })
    },
  )

  testWithPostgres(
    'the same values neither audit nor move updated_at; a change audits the previous values',
    async () => {
      await withDisposableDatabase(async (database) => {
        const tenant = await seedTenant(database)
        const repository = new DrizzleContractorPortalSettingsRepository(database.db)
        const first = await repository.save(saveParams(tenant, ENABLED_VALUES, 'first'))

        const repeated = await repository.save(saveParams(tenant, ENABLED_VALUES, 'repeat'))
        expect(repeated.updatedAt?.getTime()).toBe(first.updatedAt?.getTime())
        expect(await readAudits(database, tenant.companyId)).toHaveLength(1)

        const changed = {
          ...ENABLED_VALUES,
          coverageCitiesEnabled: false,
          inactiveRecipientDays: 90,
        }
        await repository.save(saveParams(tenant, changed, 'change'))
        const audits = await readAudits(database, tenant.companyId)
        expect(audits).toHaveLength(2)
        expect(audits[1]).toMatchObject({ afterSnapshot: changed, beforeSnapshot: ENABLED_VALUES })
        expect(await readRows(database, tenant.companyId)).toHaveLength(1)
      })
    },
  )

  testWithPostgres('the database refuses an inactivity window outside 1..365', async () => {
    await withDisposableDatabase(async (database) => {
      const tenant = await seedTenant(database)
      const repository = new DrizzleContractorPortalSettingsRepository(database.db)

      for (const inactiveRecipientDays of [0, 366]) {
        await expect(
          repository.save(saveParams(tenant, { ...ENABLED_VALUES, inactiveRecipientDays }, 'bad')),
        ).rejects.toThrow()
      }
      expect(await readRows(database, tenant.companyId)).toEqual([])
      expect(await readAudits(database, tenant.companyId)).toEqual([])
    })
  })

  testWithPostgres(
    'two concurrent first writes leave one row and one audit entry per distinct change',
    async () => {
      await withDisposableDatabase(async (database) => {
        const tenant = await seedTenant(database)
        const repository = new DrizzleContractorPortalSettingsRepository(database.db)

        await Promise.all([
          repository.save(saveParams(tenant, ENABLED_VALUES, 'a')),
          repository.save(saveParams(tenant, ENABLED_VALUES, 'b')),
        ])

        expect(await readRows(database, tenant.companyId)).toHaveLength(1)
        expect(await readAudits(database, tenant.companyId)).toHaveLength(1)
      })
    },
  )

  testWithPostgres('another company neither reads nor overwrites the configuration', async () => {
    await withDisposableDatabase(async (database) => {
      const owner = await seedTenant(database)
      const stranger = await seedTenant(database)
      const repository = new DrizzleContractorPortalSettingsRepository(database.db)
      await repository.save(saveParams(owner, ENABLED_VALUES, 'owner'))

      expect(await repository.find({ companyId: stranger.companyId })).toEqual({
        ...DEFAULT_VALUES,
        updatedAt: null,
      })
      await repository.save(
        saveParams(stranger, { ...ENABLED_VALUES, assistantEnabled: false }, 'stranger'),
      )
      expect(await repository.find({ companyId: owner.companyId })).toMatchObject(ENABLED_VALUES)
      expect(await readAudits(database, owner.companyId)).toHaveLength(1)
    })
  })
})

async function seedTenant(database: TestDatabase): Promise<Tenant> {
  const tenant: Tenant = { companyId: crypto.randomUUID(), userId: crypto.randomUUID() }
  await database.db.insert(companies).values({ id: tenant.companyId, status: 'active' })
  await database.db.insert(identityUsers).values({ id: tenant.userId, status: 'active' })
  await database.db.insert(userCompanyMemberships).values({
    companyId: tenant.companyId,
    id: crypto.randomUUID(),
    status: 'active',
    userId: tenant.userId,
  })
  return tenant
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_portalset',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) =>
      createDatabaseProvider({
        pool: { connectTimeoutSeconds: 10, max: 10, queryTimeoutMs: 20_000 },
        url: connectionString,
      }),
    operation,
  })
}
