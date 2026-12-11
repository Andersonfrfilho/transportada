/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.5, contra Postgres real: o grupo do escritório pela COMPOSIÇÃO que o `main.ts` usa
 * (`composeOfficeGroup` + `createOfficeGroupInboundPorts`), de ponta a ponta: `@bot emitir …` → prévia → `sim CÓDIGO` →
 * liquidação (oferta de fatura) → `faturar CÓDIGO 15`. Dublês só do Evolution (identidade e envio), do lote de CT-e e do
 * faturamento. Confere no banco o pedido (canal, grupo, telefone, status) e que outro telefone não confirma.
 * Sem cadastro do grupo, o inbound se comporta como antes (grupo desconhecido ou do motorista).
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { eq } from 'drizzle-orm'

import type { CreateBillingInvoiceInput } from '../../src/billing/application/billing.use-case.js'
import { runAllDatabaseMigrations } from '../../src/database/database-migration.service.js'
import { officeWhatsappGroups } from '../../src/database/database.schema.js'
import { DrizzleOfficeWhatsappGroupRepository } from '../../src/office-whatsapp-groups/infrastructure/drizzle-office-whatsapp-group.repository.js'
import {
  createEvolutionGroupIdentity,
  type EvolutionGroupDirectoryGatewayPort,
} from '../../src/whatsapp/application/evolution-group-identity.service.js'
import {
  createEvolutionGroupInbound,
  type EvolutionMessageEvent,
} from '../../src/whatsapp/application/evolution-group-inbound.service.js'
import { createDrizzleWhatsAppGroupRequestRepository } from '../../src/whatsapp/infrastructure/drizzle-whatsapp-group-request.repository.js'
import { createConfirmDocumentSelectionUseCase } from '../../src/whatsapp-commands/application/confirm-document-selection.use-case.js'
import {
  composeOfficeGroup,
  createOfficeGroupInboundPorts,
} from '../../src/whatsapp-commands/application/office-group-composition.js'
import { createSettleWhatsAppCommandUseCase } from '../../src/whatsapp-commands/application/settle-whatsapp-command.use-case.js'
import type { SettlementCteDocument } from '../../src/whatsapp-commands/application/whatsapp-command-settlement.port.js'
import { DrizzleOfficeNumberResolutionRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-office-number-resolution.repository.js'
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

const BOT = '5516900000001'
const BOT_LID = '11111111111111'
const CONNECTION = { apiKey: 'chave', baseUrl: 'https://evolution.exemplo.com', instanceName: 'x' }
const SILENT_LOGGER = { error() {}, info() {}, warn() {} }
const CTE_IDS = new Map<number, string>([
  [NUMBER_CTE_A, crypto.randomUUID()],
  [NUMBER_CTE_B, crypto.randomUUID()],
])

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_355_t45_${crypto.randomUUID().replaceAll('-', '')}`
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

function build(db: Database, world: World) {
  const scenario = buildScenario(db, world)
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
  const documents = {
    readCteDocuments: async () => authorizedCtes(world),
    readNfseInvoices: async () => [],
  }
  const office = composeOfficeGroup({
    authorization: scenario.deps.authorization,
    billing,
    commands: scenario.commands,
    confirmation: createConfirmDocumentSelectionUseCase(scenario.deps),
    documents,
    groups: new DrizzleOfficeWhatsappGroupRepository(db),
    logger: SILENT_LOGGER,
    numbers: new DrizzleOfficeNumberResolutionRepository(db),
    preview: scenario.deps,
    resolveActor: scenario.resolveActor,
  })
  const settle = createSettleWhatsAppCommandUseCase({
    authorization: scenario.deps.authorization,
    billing,
    clock: () => new Date(),
    commands: scenario.commands,
    documents,
    logger: SILENT_LOGGER,
    officeGroups: office,
    resolveActor: scenario.resolveActor,
    resume: async () => ({ failures: [], issued: 1, kind: 'dispatched' }),
  })
  const replies: { readonly mentionNumber?: string; readonly text: string }[] = []
  const gateway: EvolutionGroupDirectoryGatewayPort = {
    async getOwnerNumber() {
      return BOT
    },
    async listGroupParticipants() {
      return [{ lid: BOT_LID, number: BOT }]
    },
  }
  const claims = createDrizzleWhatsAppGroupRequestRepository(db)
  const drivers: string[] = []
  const inbound = createEvolutionGroupInbound({
    findGroupDriver: async ({ groupJid }) => {
      drivers.push(groupJid)
      return null
    },
    findOpenRequestOwner: async () => null,
    handle: async () => {
      throw new Error('o grupo do escritório não passa pelo motorista')
    },
    identity: createEvolutionGroupIdentity({ gateway }),
    officeGroups: createOfficeGroupInboundPorts(office, {
      claimMessage: (input) => claims.claimMessage(input),
      reply: ({ mentionNumber, texts }) => {
        replies.push({
          ...(mentionNumber === undefined ? {} : { mentionNumber }),
          text: texts.join('\n\n'),
        })
      },
    }),
  })
  return {
    drivers,
    invoices,
    office,
    replies,
    rows: () => scenario.rows(world.companyId),
    scenario,
    send: (providerMessageId: string, phone: string, text: string) => {
      const event: EvolutionMessageEvent = {
        chat: 'group',
        externalMessageId: providerMessageId,
        from: '',
        fromMe: false,
        groupJid: GROUP_JID,
        mentionedJids: text.startsWith(`@${BOT}`) ? [`${BOT}@s.whatsapp.net`] : [],
        participant: phone,
        pushName: 'Pessoa',
        replyToExternalMessageId: null,
        text,
        timestamp: 1_800_000_000,
        type: 'message',
      }
      return inbound.receive({
        companyId: world.companyId,
        connection: async () => CONNECTION,
        event,
        senderLid: null,
      })
    },
    settle,
  }
}

describe('grupo do escritório pela composição do main, ponta a ponta (spec 355 T4.5)', () => {
  testWithPostgres(
    'emitir → sim → liquidação → faturar 15, com o cadastro real do grupo; outro telefone não confirma nem fatura',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      await db.insert(officeWhatsappGroups).values({
        companyId: world.companyId,
        createdByUserId: world.userId,
        enabled: true,
        groupJid: GROUP_JID,
        groupName: 'Escritório',
        responsibleUserId: world.userId,
      })
      const run = build(db, world)

      expect(await run.send('P1', PHONE_ANA, `@${BOT} emitir 1300-1301`)).toBe('admitted')
      const [frozen] = await run.rows()
      expect(frozen).toMatchObject({
        channel: 'evolution_group',
        groupJid: GROUP_JID,
        requesterPhone: PHONE_ANA,
        status: 'previewed',
      })
      const code = frozen?.shortCode ?? ''
      expect(run.replies[0]).toMatchObject({ mentionNumber: PHONE_ANA })

      expect(await run.send('P2', PHONE_BIA, `@${BOT} sim ${code}`)).toBe('admitted')
      expect((await run.rows())[0]?.status).toBe('previewed')
      expect(run.scenario.batches.size).toBe(0)

      expect(await run.send('P3', PHONE_ANA, `sim ${code}`)).toBe('admitted')
      expect(run.scenario.batches.size).toBe(1)
      expect((await run.rows())[0]).toMatchObject({
        requesterPhone: PHONE_ANA,
        status: 'dispatched',
      })

      const requestId = (await run.rows())[0]?.id ?? ''
      const settled = await run.settle({
        companyId: world.companyId,
        correlationId: 'corr-t45',
        requestId,
      })
      if (settled.kind !== 'settled') throw new Error(`esperava settled, veio ${settled.kind}`)
      expect(settled.billingOffer).toEqual({ count: 2, shortCode: code })
      expect((await run.rows())[0]?.billingOfferStatus).toBe('offered')

      expect(await run.send('P4', PHONE_BIA, `@${BOT} faturar ${code} 15`)).toBe('admitted')
      expect(run.invoices.size).toBe(0)
      expect((await run.rows())[0]?.billingOfferStatus).toBe('offered')

      expect(await run.send('P5', PHONE_ANA, `faturar ${code} 15`)).toBe('admitted')
      expect(run.invoices.size).toBe(1)
      expect((await run.rows())[0]?.billingOfferStatus).toBe('accepted')
      expect(run.drivers).toEqual([])
    },
    120_000,
  )

  testWithPostgres(
    'grupo desligado no cadastro: só comando reconhecido ouve "desligada" e nada é aberto; ligado, volta a valer',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      await db.insert(officeWhatsappGroups).values({
        companyId: world.companyId,
        createdByUserId: world.userId,
        enabled: false,
        groupJid: GROUP_JID,
        groupName: 'Escritório',
        responsibleUserId: world.userId,
      })
      const run = build(db, world)

      expect(await run.send('D1', PHONE_ANA, `@${BOT} emitir 1300`)).toBe('admitted')
      expect(await run.rows()).toHaveLength(0)
      expect(run.replies).toHaveLength(1)

      await db
        .update(officeWhatsappGroups)
        .set({ enabled: true })
        .where(eq(officeWhatsappGroups.companyId, world.companyId))
      await run.send('D2', PHONE_ANA, `@${BOT} emitir 1300`)
      expect(await run.rows()).toHaveLength(1)
    },
    120_000,
  )

  testWithPostgres(
    'sem cadastro do grupo nada muda: segue para o motorista e o escritório não responde nem abre pedido',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const run = build(db, world)

      expect(await run.send('N1', PHONE_ANA, `@${BOT} emitir 1300`)).toBe('unknown_group')
      expect(run.drivers).toEqual([GROUP_JID])
      expect(run.replies).toHaveLength(0)
      expect(await run.rows()).toHaveLength(0)
      expect(
        await run.office.findOfficeGroup({ companyId: world.companyId, groupJid: GROUP_JID }),
      ).toBeNull()
    },
    120_000,
  )
})
