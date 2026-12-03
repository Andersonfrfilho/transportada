/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B6: "Mostrar Coletas no portal" contra Postgres de verdade. A chave grava com uma auditoria com antes e
 * depois (o mesmo valor não audita), outra empresa não a altera; o recorte das coletas só tem os clientes ligados da
 * conta, desligar um cliente não afeta o outro nem outra conta, e o admin sem vínculo vê "algum ligado".
 */
import { describe, expect, test } from 'bun:test'
import { asc, eq } from 'drizzle-orm'

import { ContractorPickupsNotEnabledError } from '../../src/contractor-portal/domain/contractor-portal.error.js'
import { DrizzleContractorPortalRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
import { createDatabaseProvider } from '../../src/database/database-client.service.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  auditLogs,
  companies,
  contractorPortalBindings,
  contractors,
  identityUsers,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import { DrizzleContractorRepository } from '../../src/delivery-clients/infrastructure/drizzle-contractor.repository.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDatabaseProvider>
type World = Awaited<ReturnType<typeof seedWorld>>

const AUDIT_ACTION = 'contractor.portal-pickups.changed'

describe('Mostrar Coletas no portal contra Postgres (spec 354 RF-B6)', () => {
  testWithPostgres(
    'a chave nasce ligada, grava com auditoria antes e depois e o mesmo valor não audita',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedWorld(database)
        const repository = new DrizzleContractorRepository(database.db)
        expect((await repository.findById(world.contractorOn))?.showPickupsInPortal).toBe(true)

        const off = await repository.setShowPickupsInPortal({
          ...world.contractorOn,
          ...actor(world, 'off'),
          enabled: false,
        })
        expect(off?.showPickupsInPortal).toBe(false)
        await repository.setShowPickupsInPortal({
          ...world.contractorOn,
          ...actor(world, 'repeat'),
          enabled: false,
        })

        const audits = await readAudits(database, world.companyId)
        expect(audits).toHaveLength(1)
        expect(audits[0]).toMatchObject({
          action: AUDIT_ACTION,
          actorUserId: world.userId,
          afterSnapshot: { showPickupsInPortal: false },
          beforeSnapshot: { showPickupsInPortal: true },
          correlationId: 'off',
          entityId: world.contractorOn.id,
        })
      })
    },
  )

  testWithPostgres('outra empresa não altera a chave e cliente inexistente é null', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedWorld(database)
      const stranger = await seedWorld(database)
      const repository = new DrizzleContractorRepository(database.db)

      const crossTenant = await repository.setShowPickupsInPortal({
        ...actor(stranger, 'cross'),
        companyId: stranger.companyId,
        enabled: false,
        id: world.contractorOn.id,
      })

      expect(crossTenant).toBeNull()
      expect((await repository.findById(world.contractorOn))?.showPickupsInPortal).toBe(true)
      expect(await readAudits(database, world.companyId)).toEqual([])
    })
  })

  testWithPostgres(
    'o recorte das coletas só tem os clientes ligados; desligar um não afeta o outro nem outra conta',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedWorld(database)
        const portal = new DrizzleContractorPortalRepository(database.db)

        const mixed = await portal.resolvePickupScope({ context: world.mixedAccount })
        expect(mixed.contractorIds).toEqual([world.contractorOn.id])
        expect(JSON.stringify(mixed)).not.toContain(world.contractorOff.id)
        expect(await portal.readPickupsEnabled({ context: world.mixedAccount })).toBe(true)

        await expect(portal.resolvePickupScope({ context: world.offOnlyAccount })).rejects.toThrow(
          ContractorPickupsNotEnabledError,
        )
        expect(await portal.readPickupsEnabled({ context: world.offOnlyAccount })).toBe(false)

        await new DrizzleContractorRepository(database.db).setShowPickupsInPortal({
          ...world.contractorOn,
          ...actor(world, 'turn-off'),
          enabled: false,
        })
        await expect(portal.resolvePickupScope({ context: world.mixedAccount })).rejects.toThrow(
          ContractorPickupsNotEnabledError,
        )
        expect(await portal.readPickupsEnabled({ context: world.mixedAccount })).toBe(false)
        expect(
          (await new DrizzleContractorRepository(database.db).findById(world.contractorOff))
            ?.showPickupsInPortal,
        ).toBe(false)
      })
    },
  )

  testWithPostgres(
    'o admin sem vínculo vê todos e a aba aparece se algum estiver ligado',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedWorld(database)
        const portal = new DrizzleContractorPortalRepository(database.db)

        const scope = await portal.resolvePickupScope({ context: world.adminAccount })
        expect(scope.contractorIds).toEqual([world.contractorOn.id])
        expect(await portal.readPickupsEnabled({ context: world.adminAccount })).toBe(true)

        await new DrizzleContractorRepository(database.db).setShowPickupsInPortal({
          ...world.contractorOn,
          ...actor(world, 'admin-off'),
          enabled: false,
        })
        expect(await portal.readPickupsEnabled({ context: world.adminAccount })).toBe(false)
      })
    },
  )
})

function actor(world: World, correlationId: string) {
  return { actorUserId: world.userId, correlationId }
}

function readAudits(database: TestDatabase, companyId: string) {
  return database.db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.companyId, companyId))
    .orderBy(asc(auditLogs.createdAt), asc(auditLogs.id))
}

async function seedMembership(
  database: TestDatabase,
  companyId: string,
): Promise<{ readonly membershipId: string; readonly userId: string }> {
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: membershipId, status: 'active', userId })
  return { membershipId, userId }
}

function contextFor(
  companyId: string,
  account: { readonly membershipId: string; readonly userId: string },
  roles: CompanyContext['roles'],
): CompanyContext {
  return {
    companyId,
    kind: 'company',
    membershipId: account.membershipId,
    permissions: new Set(['deliveries.track', 'pickup.request'] as const),
    roles,
    userId: account.userId,
  }
}

async function seedWorld(database: TestDatabase) {
  const companyId = crypto.randomUUID()
  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  const [contractorOn, contractorOff] = await database.db
    .insert(contractors)
    .values([
      { companyId, showPickupsInPortal: true, taxId: '90000000000101' },
      { companyId, showPickupsInPortal: false, taxId: '90000000000202' },
    ])
    .returning()
  if (contractorOn === undefined || contractorOff === undefined) throw new Error('seed failed')

  const mixed = await seedMembership(database, companyId)
  const offOnly = await seedMembership(database, companyId)
  const admin = await seedMembership(database, companyId)
  await database.db.insert(contractorPortalBindings).values([
    { companyId, contractorId: contractorOn.id, membershipId: mixed.membershipId },
    { companyId, contractorId: contractorOff.id, membershipId: mixed.membershipId },
    { companyId, contractorId: contractorOff.id, membershipId: offOnly.membershipId },
  ])

  return {
    adminAccount: contextFor(companyId, admin, ['company-admin']),
    companyId,
    contractorOff: { companyId, id: contractorOff.id },
    contractorOn: { companyId, id: contractorOn.id },
    mixedAccount: contextFor(companyId, mixed, ['contractor']),
    offOnlyAccount: contextFor(companyId, offOnly, ['contractor']),
    userId: admin.userId,
  }
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_pickupsvis',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) =>
      createDatabaseProvider({
        pool: { connectTimeoutSeconds: 10, max: 10, queryTimeoutMs: 20_000 },
        url: connectionString,
      }),
    operation,
  })
}
