/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 345 T2.4: o que só um Postgres de verdade prova no provedor da NFS-e por empresa. A empresa
 * nasce no nacional; virar para o nacional sem certificado ativo e válido é recusado sem gravar nem
 * auditar; virar para a Nota RP grava e audita uma vez; o mesmo valor não audita de novo; e outra
 * empresa não lê nem escreve esta configuração.
 */
import { describe, expect, test } from 'bun:test'
import { asc, eq } from 'drizzle-orm'

import { DrizzleNfseProviderSettingsRepository } from '../../src/companies/infrastructure/drizzle-nfse-provider-settings.repository.js'
import { createDatabaseProvider } from '../../src/database/database-client.service.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  auditLogs,
  companies,
  companyFiscalProfiles,
  digitalCertificates,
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
const CHANGED_ACTION = 'company-nfse-provider.changed'
const DAY_MS = 86_400_000

function actorOf(tenant: Tenant, correlationId: string, provider: 'nacional' | 'nota_rp') {
  return {
    companyId: tenant.companyId,
    correlationId,
    ipAddress: IP_ADDRESS,
    provider,
    userId: tenant.userId,
  }
}

function readAudits(database: TestDatabase, companyId: string) {
  return database.db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.companyId, companyId))
    .orderBy(asc(auditLogs.createdAt), asc(auditLogs.id))
}

describe('nfse provider settings repository integration (spec 345 T2.4)', () => {
  testWithPostgres('a company is born on the national provider, without certificate', async () => {
    await withDisposableDatabase(async (database) => {
      const tenant = await seedTenant(database)
      const repository = new DrizzleNfseProviderSettingsRepository(database.db)

      expect(await repository.find({ companyId: tenant.companyId })).toEqual({
        certificate: { expiresAt: null, ready: false },
        fiscalEnvironment: 'homologation',
        profiles: { active: 0, withoutNationalTaxation: 0 },
        provider: 'nacional',
        updatedAt: null,
      })
    })
  })

  testWithPostgres('switching to the Nota RP stores and audits once', async () => {
    await withDisposableDatabase(async (database) => {
      const tenant = await seedTenant(database)
      const repository = new DrizzleNfseProviderSettingsRepository(database.db)

      const saved = await repository.save(actorOf(tenant, 'corr-rp', 'nota_rp'))

      expect(saved.provider).toBe('nota_rp')
      expect(saved.updatedAt).not.toBeNull()
      const audits = await readAudits(database, tenant.companyId)
      expect(audits).toHaveLength(1)
      expect(audits[0]).toMatchObject({
        action: CHANGED_ACTION,
        actorUserId: tenant.userId,
        afterSnapshot: { provider: 'nota_rp' },
        beforeSnapshot: { provider: 'nacional' },
        companyId: tenant.companyId,
        correlationId: 'corr-rp',
        metadata: { ipAddress: IP_ADDRESS },
        permission: 'settings.manage',
      })

      await repository.save(actorOf(tenant, 'corr-rp-again', 'nota_rp'))
      expect(await readAudits(database, tenant.companyId)).toHaveLength(1)
    })
  })

  testWithPostgres(
    'going back to the national provider needs an active valid certificate',
    async () => {
      await withDisposableDatabase(async (database) => {
        const tenant = await seedTenant(database)
        const repository = new DrizzleNfseProviderSettingsRepository(database.db)
        await repository.save(actorOf(tenant, 'to-rp', 'nota_rp'))

        let code: string | undefined
        try {
          await repository.save(actorOf(tenant, 'to-national', 'nacional'))
        } catch (error) {
          code = (error as { code?: string }).code
        }
        expect(code).toBe('NFSE_CERTIFICATE_MISSING')
        expect((await repository.find({ companyId: tenant.companyId })).provider).toBe('nota_rp')
        expect(await readAudits(database, tenant.companyId)).toHaveLength(1)

        await seedCertificate(database, tenant, { expiresInDays: -1, status: 'active' })
        let expiredCode: string | undefined
        try {
          await repository.save(actorOf(tenant, 'to-national-expired', 'nacional'))
        } catch (error) {
          expiredCode = (error as { code?: string }).code
        }
        expect(expiredCode).toBe('NFSE_CERTIFICATE_MISSING')
      })
    },
  )

  testWithPostgres(
    'with a valid certificate the switch back works and the readiness shows it',
    async () => {
      await withDisposableDatabase(async (database) => {
        const tenant = await seedTenant(database)
        const repository = new DrizzleNfseProviderSettingsRepository(database.db)
        await seedCertificate(database, tenant, { expiresInDays: 90, status: 'active' })
        await repository.save(actorOf(tenant, 'to-rp', 'nota_rp'))

        const saved = await repository.save(actorOf(tenant, 'to-national', 'nacional'))

        expect(saved.provider).toBe('nacional')
        expect(saved.certificate.ready).toBe(true)
        expect(saved.certificate.expiresAt).toBeInstanceOf(Date)
        expect(await readAudits(database, tenant.companyId)).toHaveLength(2)
      })
    },
  )

  testWithPostgres(
    'a company without a fiscal profile answers COMPANY_FISCAL_PROFILE_MISSING',
    async () => {
      await withDisposableDatabase(async (database) => {
        const tenant = await seedTenant(database, { withProfile: false })
        const repository = new DrizzleNfseProviderSettingsRepository(database.db)

        let code: string | undefined
        try {
          await repository.find({ companyId: tenant.companyId })
        } catch (error) {
          code = (error as { code?: string }).code
        }
        expect(code).toBe('COMPANY_FISCAL_PROFILE_MISSING')
      })
    },
  )

  testWithPostgres('another company neither reads nor writes this configuration', async () => {
    await withDisposableDatabase(async (database) => {
      const tenantA = await seedTenant(database)
      const tenantB = await seedTenant(database)
      const repository = new DrizzleNfseProviderSettingsRepository(database.db)

      await repository.save(actorOf(tenantA, 'a-rp', 'nota_rp'))

      expect((await repository.find({ companyId: tenantB.companyId })).provider).toBe('nacional')
      expect(await readAudits(database, tenantB.companyId)).toEqual([])
      expect((await repository.find({ companyId: tenantA.companyId })).provider).toBe('nota_rp')
    })
  })
})

async function seedTenant(
  database: TestDatabase,
  options: { readonly withProfile?: boolean } = {},
): Promise<Tenant> {
  const tenant: Tenant = { companyId: crypto.randomUUID(), userId: crypto.randomUUID() }
  await database.db.insert(companies).values({ id: tenant.companyId, status: 'active' })
  await database.db.insert(identityUsers).values({ id: tenant.userId, status: 'active' })
  await database.db.insert(userCompanyMemberships).values({
    companyId: tenant.companyId,
    id: crypto.randomUUID(),
    status: 'active',
    userId: tenant.userId,
  })
  if (options.withProfile === false) return tenant
  await database.db.insert(companyFiscalProfiles).values({
    city: 'Ribeirao Preto',
    cityIbgeCode: '3543402',
    cnpj: uniqueCnpj(),
    companyId: tenant.companyId,
    complement: '',
    district: 'Centro',
    email: 'fiscal@example.test',
    legalName: 'Transportadora Provedor Ltda',
    municipalRegistration: '123456',
    number: '100',
    phone: '1630000000',
    postalCode: '14000000',
    rntrc: '58151044',
    state: 'SP',
    stateRegistration: '110000000000',
    street: 'Rua da Transportadora',
    taxRegime: '1',
    tradeName: 'Transportadora Provedor',
  })
  return tenant
}

function uniqueCnpj(): string {
  return String(Math.floor(Math.random() * 1e14)).padStart(14, '0')
}

async function seedCertificate(
  database: TestDatabase,
  tenant: Tenant,
  options: { readonly expiresInDays: number; readonly status: 'active' | 'retired' },
): Promise<void> {
  const now = Date.now()
  await database.db.insert(digitalCertificates).values({
    companyId: tenant.companyId,
    createdByUserId: tenant.userId,
    expiresAt: new Date(now + options.expiresInDays * DAY_MS),
    fingerprint: crypto.randomUUID().replaceAll('-', ''),
    purpose: 'cte',
    secretEnvelope: { sealed: true },
    status: options.status,
    validatedCnpj: '61156864000191',
    validFrom: new Date(now - 400 * DAY_MS),
    version: 1n,
  })
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_nfseprov',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) =>
      createDatabaseProvider({
        pool: { connectTimeoutSeconds: 10, max: 10, queryTimeoutMs: 20_000 },
        url: connectionString,
      }),
    operation,
  })
}
