/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.8, contra Postgres real: o CICLO pelo `evolution-group-inbound` de verdade. `@bot emitir …` → prévia →
 * `sim CÓDIGO`, com os repositórios reais (número, pedido, claim da mensagem) e dublês só do Evolution (identidade e envio)
 * e do lote de CT-e. Confere no banco o canal, o grupo e o telefone do pedido, e que outro telefone não confirma.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { eq } from 'drizzle-orm'

import { runAllDatabaseMigrations } from '../../src/database/database-migration.service.js'
import { whatsappGroupRequestMessages } from '../../src/database/database.schema.js'
import {
  createEvolutionGroupIdentity,
  type EvolutionGroupDirectoryGatewayPort,
} from '../../src/whatsapp/application/evolution-group-identity.service.js'
import {
  createEvolutionGroupInbound,
  type EvolutionMessageEvent,
} from '../../src/whatsapp/application/evolution-group-inbound.service.js'
import { createDrizzleWhatsAppGroupRequestRepository } from '../../src/whatsapp/infrastructure/drizzle-whatsapp-group-request.repository.js'
import { createOfficeGroupCommandService } from '../../src/whatsapp-commands/application/office-group-command.service.js'
import {
  buildScenario,
  type Database,
  GROUP_JID,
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

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_355_t38_${crypto.randomUUID().replaceAll('-', '')}`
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

describe('grupo do escritório pelo inbound, ciclo real (spec 355 T3.8)', () => {
  testWithPostgres(
    '@bot emitir → prévia → sim CÓDIGO: um lote, resposta no grupo e pedido com canal, grupo e telefone',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const office = buildOffice(db, world)

      expect(await office.send('M1', PHONE_ANA, `@${BOT} emitir 1300-1301`)).toBe('admitted')
      const [frozen] = await office.rows()
      expect(frozen).toMatchObject({
        channel: 'evolution_group',
        groupJid: GROUP_JID,
        requesterPhone: PHONE_ANA,
        status: 'previewed',
      })
      const code = frozen?.shortCode ?? ''
      expect(code).toMatch(/^[A-Z0-9]{4}$/)
      expect(office.replies).toHaveLength(1)
      expect(office.replies[0]).toMatchObject({ mentionNumber: PHONE_ANA })
      expect(office.replies[0]?.text).toContain(code)

      // Outra pessoa não confirma, nem marcando o bot: a recusa é a do caso de uso e o pedido segue aberto.
      expect(await office.send('M2', PHONE_BIA, `@${BOT} sim ${code}`)).toBe('admitted')
      expect((await office.rows())[0]?.status).toBe('previewed')
      expect(office.scenario.batches.size).toBe(0)
      expect(office.replies).toHaveLength(2)

      // Quem pediu confirma sem marcar o bot: tem pedido aberto, então a resposta vale (owner_reply).
      expect(await office.send('M3', PHONE_ANA, `sim ${code}`)).toBe('admitted')
      expect(office.scenario.batches.size).toBe(1)
      const [after] = await office.rows()
      expect(after).toMatchObject({ requesterPhone: PHONE_ANA, status: 'dispatched' })
      expect(office.replies).toHaveLength(3)
      expect(office.replies[2]?.text).toContain('Enviado')

      // Reentrega do Evolution: sem efeito algum (a marcada é duplicada; a sem marca já não tem pedido aberto).
      expect(await office.send('M1', PHONE_ANA, `@${BOT} emitir 1300-1301`)).toBe('duplicate')
      expect(await office.send('M3', PHONE_ANA, `sim ${code}`)).toBe('not_addressed')
      expect(office.scenario.batches.size).toBe(1)
      expect(office.replies).toHaveLength(3)
      const claimed = await db
        .select()
        .from(whatsappGroupRequestMessages)
        .where(eq(whatsappGroupRequestMessages.companyId, world.companyId))
      expect(claimed.map((row) => row.providerMessageId).sort()).toEqual(['M1', 'M2', 'M3'])
      expect(claimed.every((row) => row.senderNumber.length >= 10)).toBe(true)
    },
    120_000,
  )

  testWithPostgres(
    'cancelar: só o próprio remetente expira a própria prévia; outro telefone ouve que não há pedido seu',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const office = buildOffice(db, world)
      await office.send('C1', PHONE_ANA, `@${BOT} emitir 1300`)
      const [frozen] = await office.rows()
      const code = frozen?.shortCode ?? ''

      await office.send('C2', PHONE_BIA, `@${BOT} cancelar`)
      expect(office.replies.at(-1)?.text).toContain('Não há pedido aberto seu')
      await office.send('C3', PHONE_BIA, `@${BOT} cancelar ${code}`)
      expect(office.replies.at(-1)?.text).toContain('Não há pedido aberto seu')
      expect((await office.rows())[0]?.status).toBe('previewed')

      await office.send('C4', PHONE_ANA, `@${BOT} cancelar`)
      expect(office.replies.at(-1)?.text).toContain('Pedido cancelado')
      expect((await office.rows())[0]?.status).toBe('expired')

      // Cancelado, o código não confirma mais.
      await office.send('C5', PHONE_ANA, `@${BOT} sim ${code}`)
      expect(office.replies.at(-1)?.text).toContain('venceu')
      expect(office.scenario.batches.size).toBe(0)
    },
    120_000,
  )
})

function buildOffice(db: Database, world: World) {
  const scenario = buildScenario(db, world)
  const claims = createDrizzleWhatsAppGroupRequestRepository(db)
  const replies: { readonly mentionNumber?: string; readonly text: string }[] = []
  const gateway: EvolutionGroupDirectoryGatewayPort = {
    async getOwnerNumber() {
      return BOT
    },
    async listGroupParticipants() {
      return [{ lid: BOT_LID, number: BOT }]
    },
  }
  const command = createOfficeGroupCommandService({
    cancel: (input) => scenario.commands.cancelOfficePreview(input),
    confirm: scenario.confirmUseCase,
    findGroup: async () => ({ enabled: true, responsibleUserId: world.userId }),
    logger: { warn: () => undefined },
    preview: scenario.previewUseCase,
  })
  const inbound = createEvolutionGroupInbound({
    findGroupDriver: async () => null,
    findOpenRequestOwner: async () => null,
    handle: async () => {
      throw new Error('o grupo do escritório não passa pelo motorista')
    },
    identity: createEvolutionGroupIdentity({ gateway }),
    officeGroups: {
      claimMessage: (input) => claims.claimMessage(input),
      command,
      findOfficeGroup: async ({ companyId, groupJid }) =>
        companyId === world.companyId && groupJid === GROUP_JID
          ? { enabled: true, groupName: 'Escritório', responsibleUserId: world.userId }
          : null,
      findOpenOfficeRequestByRequester: (input) =>
        scenario.commands.findOpenOfficeRequestByRequester({ ...input, now: new Date() }),
      reply: ({ mentionNumber, texts }) => {
        replies.push({
          ...(mentionNumber === undefined ? {} : { mentionNumber }),
          text: texts.join('\n\n'),
        })
      },
    },
  })
  return {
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
  }
}

function requireDatabase(): Database {
  if (shared === undefined) throw new Error('A PostgreSQL test URL is required')
  return shared.database.db
}
