/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.1, contra Postgres real: o pedido `dispatched` do grupo do escritório liquida SEM faturar e oferece a fatura
 * por 24 h no mesmo UPDATE; o pedido `meta_direct` liquida como na 144. O pedido sai do ciclo real (prévia + `sim`); a
 * resposta da SEFAZ é o leitor de documentos simulado (um autorizado, um rejeitado), e o faturamento é o caso de uso real,
 * para a contagem de faturas no banco provar que nada foi criado.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { eq } from 'drizzle-orm'

import { createBillingUseCase } from '../../src/billing/application/billing.use-case.js'
import { DrizzleBillingRepository } from '../../src/billing/infrastructure/drizzle-billing.repository.js'
import { createIdempotencyFingerprintService } from '../../src/companies/application/idempotency-fingerprint.service.js'
import { runAllDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  billingInvoices,
  officeWhatsappGroups,
  whatsAppCommandRequests,
} from '../../src/database/database.schema.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import { TenantContextService } from '../../src/identity/application/tenant-context.service.js'
import { DrizzleMembershipRepository } from '../../src/identity/infrastructure/drizzle-membership.repository.js'
import { createSettleWhatsAppCommandUseCase } from '../../src/whatsapp-commands/application/settle-whatsapp-command.use-case.js'
import type { SettlementCteDocument } from '../../src/whatsapp-commands/application/whatsapp-command-settlement.port.js'
import { DrizzleWhatsAppCommandRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-whatsapp-command.repository.js'
import {
  buildScenario,
  type Database,
  GROUP_JID,
  NUMBER_CTE_A,
  NUMBER_CTE_B,
  PHONE_ANA,
  seedWorld,
  type World,
} from '../fixtures/office-group-world.fixture.js'

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test
const SILENT_LOGGER = { error() {}, info() {}, warn() {} }
const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_355_t41_${crypto.randomUUID().replaceAll('-', '')}`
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

function requireDatabase(): Database {
  if (shared === undefined) throw new Error('banco de teste indisponível')
  return shared.database.db
}

/** Pedido do grupo `dispatched` (ciclo real) e o cadastro do grupo do escritório com o responsável do mundo. */
async function dispatchedOfficeRequest(db: Database, world: World, groupEnabled: boolean) {
  await db.insert(officeWhatsappGroups).values({
    companyId: world.companyId,
    createdByUserId: world.userId,
    enabled: groupEnabled,
    groupJid: GROUP_JID,
    groupName: 'Escritório',
    responsibleUserId: world.userId,
  })
  const scenario = buildScenario(db, world)
  const preview = await scenario.openPreview(world, PHONE_ANA)
  const confirmed = await scenario.confirm(world, preview.shortCode, PHONE_ANA)
  expect(confirmed.kind).toBe('confirmed')
  return { requestId: preview.requestId, shortCode: preview.shortCode }
}

function buildSettle(db: Database, world: World, past: boolean) {
  const fingerprints = createIdempotencyFingerprintService({ key: new Uint8Array(32).fill(9) })
  const realBilling = createBillingUseCase({
    clock: { now: () => new Date().toISOString() },
    fingerprintService: fingerprints,
    unitOfWork: new DrizzleBillingRepository(db),
  })
  const billingCalls: number[] = []
  const tenantContext = new TenantContextService({
    repository: new DrizzleMembershipRepository(db),
  })
  const ctes = (): readonly SettlementCteDocument[] => [
    {
      cteDocumentId: crypto.randomUUID(),
      errorCause: undefined,
      errorCode: undefined,
      invoiceIdempotencyKey: undefined,
      nfeDocumentId: world.documentIds.get(NUMBER_CTE_A) ?? '',
      nfeNumber: String(NUMBER_CTE_A),
      status: 'authorized',
    },
    {
      cteDocumentId: undefined,
      errorCause: 'Duplicidade de CT-e',
      errorCode: '539',
      invoiceIdempotencyKey: undefined,
      nfeDocumentId: world.documentIds.get(NUMBER_CTE_B) ?? '',
      nfeNumber: String(NUMBER_CTE_B),
      status: 'rejected',
    },
  ]
  const now = past ? new Date(Date.now() + 5 * MINUTE_MS) : new Date()
  return {
    billingCalls,
    now,
    settle: createSettleWhatsAppCommandUseCase({
      authorization: new AuthorizationService(),
      billing: {
        create(input) {
          billingCalls.push(1)
          return realBilling.create(input)
        },
      },
      clock: () => now,
      commands: new DrizzleWhatsAppCommandRepository(db),
      documents: {
        readCteDocuments: async () => ctes(),
        readNfseInvoices: async () => [],
      },
      logger: SILENT_LOGGER,
      officeGroups: {
        async findOfficeGroup(input) {
          const [row] = await db
            .select({ enabled: officeWhatsappGroups.enabled })
            .from(officeWhatsappGroups)
            .where(eq(officeWhatsappGroups.companyId, input.companyId))
          return row ?? null
        },
      },
      resolveActor: (input) =>
        tenantContext.resolveCompanyForUser({ ...input, channel: 'whatsapp' }),
      resume: async () => ({ failures: [], issued: 1, kind: 'dispatched' }),
    }),
  }
}

async function countInvoices(db: Database, companyId: string): Promise<number> {
  const rows = await db
    .select()
    .from(billingInvoices)
    .where(eq(billingInvoices.companyId, companyId))
  return rows.length
}

describe('a liquidação do pedido do grupo do escritório, contra Postgres (spec 355 T4.1)', () => {
  testWithPostgres(
    'autorizado + rejeitado: liquida, oferece a fatura por 24 h, não cria fatura e a repetição não muda nada',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const { requestId, shortCode } = await dispatchedOfficeRequest(db, world, true)
      // As duas horas de espera da 144 não importam aqui: o resultado é final (autorizado + rejeitado).
      const scenario = buildSettle(db, world, false)

      const outcome = await scenario.settle({
        companyId: world.companyId,
        correlationId: 'corr-t41',
        requestId,
      })

      if (outcome.kind !== 'settled') throw new Error(`esperava settled, veio ${outcome.kind}`)
      expect([outcome.status, outcome.settlementOutcome]).toEqual(['settled', 'completed'])
      expect(outcome.delivery).toEqual({ group: GROUP_JID })
      expect(outcome.billingOffer).toEqual({ count: 1, shortCode })
      expect(outcome.message).toBeUndefined()
      expect(outcome.groupMessage?.text).toContain('1 CT-e autorizado')
      expect(outcome.groupMessage?.text).toContain('539')
      const [row] = await db
        .select()
        .from(whatsAppCommandRequests)
        .where(eq(whatsAppCommandRequests.id, requestId))
      expect(row).toMatchObject({ billingOfferStatus: 'offered', status: 'settled' })
      const expiresAt = row?.billingOfferExpiresAt?.getTime() ?? 0
      expect(Math.abs(expiresAt - (scenario.now.getTime() + 24 * HOUR_MS))).toBeLessThan(MINUTE_MS)
      expect(scenario.billingCalls).toEqual([])
      expect(await countInvoices(db, world.companyId)).toBe(0)

      const again = await scenario.settle({
        companyId: world.companyId,
        correlationId: 'retry',
        requestId,
      })
      expect(again).toEqual({ kind: 'already_settled' })
      expect(await countInvoices(db, world.companyId)).toBe(0)
    },
    120_000,
  )

  testWithPostgres(
    'grupo desligado: liquida sem oferta e sem entrega, e nada é faturado',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const { requestId } = await dispatchedOfficeRequest(db, world, false)
      const scenario = buildSettle(db, world, false)

      const outcome = await scenario.settle({
        companyId: world.companyId,
        correlationId: 'corr-t41-off',
        requestId,
      })

      if (outcome.kind !== 'settled') throw new Error(`esperava settled, veio ${outcome.kind}`)
      expect(outcome.delivery).toBe('none')
      expect(outcome.groupMessage).toBeUndefined()
      const [row] = await db
        .select()
        .from(whatsAppCommandRequests)
        .where(eq(whatsAppCommandRequests.id, requestId))
      expect(row?.status).toBe('settled')
      expect(row?.billingOfferStatus).toBeNull()
      expect(row?.billingOfferExpiresAt).toBeNull()
      expect(await countInvoices(db, world.companyId)).toBe(0)
    },
    120_000,
  )
})
