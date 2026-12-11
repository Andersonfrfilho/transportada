/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.3, contra Postgres real: do pedido do grupo liquidado com oferta de 24 h até `faturar <código> <dias>`. O
 * pedido sai do ciclo real (prévia + `sim` + liquidação); só a SEFAZ (leitor de documentos) e o caso de uso de faturamento
 * são dublês — este, idempotente pela chave como o real, para contar faturas. O banco prova o `accepted` e o `due_date`.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq } from 'drizzle-orm'

import { runAllDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  officeWhatsappGroups,
  whatsAppCommandRequests,
} from '../../src/database/database.schema.js'
import type { CreateBillingInvoiceInput } from '../../src/billing/application/billing.use-case.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import { TenantContextService } from '../../src/identity/application/tenant-context.service.js'
import { DrizzleMembershipRepository } from '../../src/identity/infrastructure/drizzle-membership.repository.js'
import { createOfficeGroupBillingUseCase } from '../../src/whatsapp-commands/application/office-group-billing.use-case.js'
import { resolveDueDate } from '../../src/whatsapp-commands/domain/document-selection.policy.js'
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
  PHONE_BIA,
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

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_355_t43_${crypto.randomUUID().replaceAll('-', '')}`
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

/** Pedido do grupo `dispatched` (ciclo real) com o cadastro do grupo e o responsável do mundo. */
async function dispatchedOfficeRequest(db: Database, world: World) {
  await db.insert(officeWhatsappGroups).values({
    companyId: world.companyId,
    createdByUserId: world.userId,
    enabled: true,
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

/** Os dois CT-e autorizados, com ids estáveis entre a liquidação e a fatura. */
function authorizedCtes(world: World): readonly SettlementCteDocument[] {
  return [NUMBER_CTE_A, NUMBER_CTE_B].map((number) => ({
    cteDocumentId: CTE_IDS.get(number) ?? '',
    errorCause: undefined,
    errorCode: undefined,
    invoiceIdempotencyKey: undefined,
    nfeDocumentId: world.documentIds.get(number) ?? '',
    nfeNumber: String(number),
    status: 'authorized',
  }))
}

const CTE_IDS = new Map<number, string>([
  [NUMBER_CTE_A, crypto.randomUUID()],
  [NUMBER_CTE_B, crypto.randomUUID()],
])

function buildBilling(db: Database, world: World) {
  const tenantContext = new TenantContextService({
    repository: new DrizzleMembershipRepository(db),
  })
  const resolveActor = (input: { readonly companyId: string; readonly userId: string }) =>
    tenantContext.resolveCompanyForUser({ ...input, channel: 'whatsapp' })
  const commands = new DrizzleWhatsAppCommandRepository(db)
  const documents = {
    readCteDocuments: async () => authorizedCtes(world),
    readNfseInvoices: async () => [],
  }
  const invoices = new Map<string, Record<string, unknown>>()
  const billingCalls: CreateBillingInvoiceInput[] = []
  const billing = {
    async create(input: CreateBillingInvoiceInput) {
      billingCalls.push(input)
      const existing = invoices.get(input.idempotencyKey)
      if (existing !== undefined) return existing
      const invoice = {
        customerName: 'Cliente Integração',
        id: crypto.randomUUID(),
        invoiceNumber: BigInt(invoices.size + 1),
        totalAmount: `${input.cteDocumentIds.length * 500}.00`,
      }
      invoices.set(input.idempotencyKey, invoice)
      return invoice
    },
  }
  const authorization = new AuthorizationService()
  const settle = createSettleWhatsAppCommandUseCase({
    authorization,
    billing,
    clock: () => new Date(),
    commands,
    documents,
    logger: SILENT_LOGGER,
    officeGroups: { findOfficeGroup },
    resolveActor,
    resume: async () => ({ failures: [], issued: 1, kind: 'dispatched' }),
  })
  async function findOfficeGroup(input: { readonly companyId: string }) {
    const [row] = await db
      .select({ enabled: officeWhatsappGroups.enabled })
      .from(officeWhatsappGroups)
      .where(eq(officeWhatsappGroups.companyId, input.companyId))
    return row ?? null
  }
  const bill = createOfficeGroupBillingUseCase({
    authorization,
    billing,
    commands,
    documents,
    findGroup: async (input) => {
      const [row] = await db
        .select({
          enabled: officeWhatsappGroups.enabled,
          responsibleUserId: officeWhatsappGroups.responsibleUserId,
        })
        .from(officeWhatsappGroups)
        .where(
          and(
            eq(officeWhatsappGroups.companyId, input.companyId),
            eq(officeWhatsappGroups.groupJid, input.groupJid),
          ),
        )
      return row ?? null
    },
    logger: SILENT_LOGGER,
    resolveActor,
  })
  return { bill, billingCalls, invoices, settle }
}

async function settledWithOffer(db: Database) {
  const world = await seedWorld(db)
  const { requestId, shortCode } = await dispatchedOfficeRequest(db, world)
  const billing = buildBilling(db, world)
  const settled = await billing.settle({
    companyId: world.companyId,
    correlationId: 'corr-t43',
    requestId,
  })
  if (settled.kind !== 'settled') throw new Error(`esperava settled, veio ${settled.kind}`)
  expect(settled.billingOffer).toEqual({ count: 2, shortCode })
  return { ...billing, requestId, shortCode, world }
}

async function requestRow(db: Database, requestId: string) {
  const [row] = await db
    .select()
    .from(whatsAppCommandRequests)
    .where(eq(whatsAppCommandRequests.id, requestId))
  return row
}

describe('faturar <código> <dias> pelo grupo do escritório, contra Postgres (spec 355 T4.3)', () => {
  testWithPostgres(
    'faturar 15: aceita a oferta com o vencimento, cria UMA fatura por tomador e a repetição responde já faturado sem segunda fatura',
    async () => {
      const db = requireDatabase()
      const scenario = await settledWithOffer(db)
      const now = new Date()
      const input = {
        code: scenario.shortCode,
        companyId: scenario.world.companyId,
        groupJid: GROUP_JID,
        now,
        requesterPhone: PHONE_ANA,
      }
      const dueDate = resolveDueDate({ days: 15, now })

      const outcome = await scenario.bill({ ...input, dueDays: 15 })

      if (outcome.kind !== 'billed') throw new Error(`esperava billed, veio ${outcome.kind}`)
      expect(outcome.invoices).toHaveLength(1)
      expect(outcome.invoices[0]).toMatchObject({ amountCents: 100000n, dueDate, number: '1' })
      expect(scenario.invoices.size).toBe(1)
      expect(scenario.billingCalls[0]?.cteDocumentIds.toSorted()).toEqual(
        [...CTE_IDS.values()].toSorted(),
      )
      expect(scenario.billingCalls[0]?.dueDate).toBe(dueDate)
      const row = await requestRow(db, scenario.requestId)
      expect(row).toMatchObject({ billingOfferStatus: 'accepted', dueDate })

      const again = await scenario.bill({ ...input, dueDays: 30 })

      expect(again.kind).toBe('already_billed')
      expect(scenario.invoices.size).toBe(1)
      expect(scenario.billingCalls.every((call) => call.dueDate === dueDate)).toBe(true)
      expect((await requestRow(db, scenario.requestId))?.dueDate).toBe(dueDate)
    },
    120_000,
  )

  testWithPostgres(
    'outro telefone não fatura: a oferta continua offered, sem vencimento e sem fatura',
    async () => {
      const db = requireDatabase()
      const scenario = await settledWithOffer(db)

      const outcome = await scenario.bill({
        code: scenario.shortCode,
        companyId: scenario.world.companyId,
        dueDays: 15,
        groupJid: GROUP_JID,
        now: new Date(),
        requesterPhone: PHONE_BIA,
      })

      expect(outcome.kind).toBe('not_requester')
      expect(scenario.billingCalls).toEqual([])
      expect(await requestRow(db, scenario.requestId)).toMatchObject({
        billingOfferStatus: 'offered',
        dueDate: null,
      })
    },
    120_000,
  )

  testWithPostgres(
    'oferta vencida recusa: nada é faturado nem gravado',
    async () => {
      const db = requireDatabase()
      const scenario = await settledWithOffer(db)
      const expiredAt = new Date(Date.now() - 60_000)
      await db
        .update(whatsAppCommandRequests)
        .set({ billingOfferExpiresAt: expiredAt })
        .where(eq(whatsAppCommandRequests.id, scenario.requestId))

      const outcome = await scenario.bill({
        code: scenario.shortCode,
        companyId: scenario.world.companyId,
        dueDays: 15,
        groupJid: GROUP_JID,
        now: new Date(),
        requesterPhone: PHONE_ANA,
      })

      expect(outcome.kind).toBe('offer_expired')
      expect(scenario.billingCalls).toEqual([])
      expect(await requestRow(db, scenario.requestId)).toMatchObject({
        billingOfferStatus: 'offered',
        dueDate: null,
      })
    },
    120_000,
  )
})
