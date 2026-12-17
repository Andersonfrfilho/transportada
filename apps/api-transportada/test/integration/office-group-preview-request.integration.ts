/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.5, contra Postgres real: o pedido do grupo do escritório. Quem garante "uma prévia aberta por pessoa e
 * grupo" é o lock da transação + o `UPDATE … WHERE status = 'previewed'`, e quem garante o código curto único é o
 * índice parcial — só um banco de verdade serializa isso.
 */
import { describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq } from 'drizzle-orm'

import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companies,
  identityUsers,
  userCompanyMemberships,
  whatsAppCommandRequests,
} from '../../src/database/database.schema.js'
import { OfficeShortCodeExhaustedError } from '../../src/whatsapp-commands/domain/office-short-code.error.js'
import { DrizzleWhatsAppCommandRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-whatsapp-command.repository.js'
import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

const HASH = 'e'.repeat(64)
const MINUTE_MS = 60_000
const GROUP_A = '120363000000000001@g.us'
const GROUP_B = '120363000000000002@g.us'
const PHONE_ANA = '5511911110001'
const PHONE_BIA = '5511911110002'

/** Sequência fixa de códigos; depois do último, repete o último. */
function codes(...sequence: readonly string[]): { calls: () => number; generate: () => string } {
  let cursor = 0
  return {
    calls: () => cursor,
    generate: () => {
      const code = sequence[Math.min(cursor, sequence.length - 1)] ?? 'AAAA'
      cursor += 1
      return code
    },
  }
}

describe('pedido do grupo do escritório — uma prévia aberta por pessoa e grupo', () => {
  testWithPostgres(
    'comando novo da mesma pessoa expira a prévia anterior (status expired)',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const { companyId, repository, userId } = await seed(db, codes('AAAA', 'BBBB', 'CCCC'))

        const first = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_A,
          phone: PHONE_ANA,
        })
        const second = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_A,
          phone: PHONE_ANA,
        })

        expect(first.shortCode).toBe('AAAA')
        expect(second.shortCode).toBe('BBBB')
        expect(second.channel).toBe('evolution_group')
        expect(second.groupJid).toBe(GROUP_A)
        expect(second.requesterPhone).toBe(PHONE_ANA)
        expect((await repository.findById({ companyId, id: first.id }))?.status).toBe('expired')
        expect((await repository.findById({ companyId, id: second.id }))?.status).toBe('previewed')
      })
    },
  )

  testWithPostgres('outra pessoa e outro grupo NÃO são expirados', async () => {
    await withDisposableDatabase(async ({ db }) => {
      const { companyId, repository, userId } = await seed(
        db,
        codes('AAAA', 'BBBB', 'CCCC', 'DDDD'),
      )

      const ana = await open(repository, { companyId, userId, groupJid: GROUP_A, phone: PHONE_ANA })
      const bia = await open(repository, { companyId, userId, groupJid: GROUP_A, phone: PHONE_BIA })
      const anaOtherGroup = await open(repository, {
        companyId,
        userId,
        groupJid: GROUP_B,
        phone: PHONE_ANA,
      })
      await open(repository, { companyId, userId, groupJid: GROUP_A, phone: PHONE_ANA })

      expect((await repository.findById({ companyId, id: ana.id }))?.status).toBe('expired')
      expect((await repository.findById({ companyId, id: bia.id }))?.status).toBe('previewed')
      expect((await repository.findById({ companyId, id: anaOtherGroup.id }))?.status).toBe(
        'previewed',
      )
    })
  })

  testWithPostgres('pedido já confirmado da mesma pessoa não é tocado', async () => {
    await withDisposableDatabase(async ({ db }) => {
      const { companyId, repository, userId } = await seed(db, codes('AAAA', 'BBBB'))
      const first = await open(repository, {
        companyId,
        userId,
        groupJid: GROUP_A,
        phone: PHONE_ANA,
      })
      await db
        .update(whatsAppCommandRequests)
        .set({ confirmedAt: new Date(), status: 'dispatched' })
        .where(eq(whatsAppCommandRequests.id, first.id))

      await open(repository, { companyId, userId, groupJid: GROUP_A, phone: PHONE_ANA })

      expect((await repository.findById({ companyId, id: first.id }))?.status).toBe('dispatched')
    })
  })

  testWithPostgres(
    'dois comandos simultâneos da mesma pessoa terminam com UMA previewed',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const { companyId, repository, userId } = await seed(
          db,
          codes('AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE', 'FFFF'),
        )

        await Promise.all(
          Array.from({ length: 6 }, () =>
            open(repository, { companyId, userId, groupJid: GROUP_A, phone: PHONE_ANA }),
          ),
        )

        const rows = await db
          .select({ status: whatsAppCommandRequests.status })
          .from(whatsAppCommandRequests)
          .where(
            and(
              eq(whatsAppCommandRequests.companyId, companyId),
              eq(whatsAppCommandRequests.requesterPhone, PHONE_ANA),
            ),
          )
        expect(rows).toHaveLength(6)
        expect(rows.filter((row) => row.status === 'previewed')).toHaveLength(1)
        expect(rows.filter((row) => row.status === 'expired')).toHaveLength(5)
      })
    },
  )
})

describe('pedido do grupo do escritório — código curto', () => {
  testWithPostgres('colisão no índice parcial: tenta de novo com outro código', async () => {
    await withDisposableDatabase(async ({ db }) => {
      const generator = codes('AAAA', 'AAAA', 'AAAA', 'BBBB')
      const { companyId, repository, userId } = await seed(db, generator)
      const ana = await open(repository, { companyId, userId, groupJid: GROUP_A, phone: PHONE_ANA })
      expect(ana.shortCode).toBe('AAAA')

      const bia = await open(repository, { companyId, userId, groupJid: GROUP_A, phone: PHONE_BIA })

      expect(bia.shortCode).toBe('BBBB')
      expect(generator.calls()).toBe(4)
      expect((await repository.findById({ companyId, id: ana.id }))?.status).toBe('previewed')
    })
  })

  testWithPostgres(
    '5 colisões seguidas: erro tipado, sem telefone, e a transação inteira desfaz (a prévia anterior segue aberta)',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const generator = codes('AAAA', 'BBBB', 'AAAA')
        const { companyId, repository, userId } = await seed(db, generator)
        await open(repository, { companyId, userId, groupJid: GROUP_A, phone: PHONE_ANA })
        const biaBefore = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_A,
          phone: PHONE_BIA,
        })
        expect(biaBefore.shortCode).toBe('BBBB')

        const error = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_A,
          phone: PHONE_BIA,
        }).catch((caught: unknown) => caught)

        expect(error).toBeInstanceOf(OfficeShortCodeExhaustedError)
        expect(String((error as Error).message)).not.toContain(PHONE_BIA)
        expect(generator.calls()).toBe(2 + 5)
        expect((await repository.findById({ companyId, id: biaBefore.id }))?.status).toBe(
          'previewed',
        )
        const rows = await db
          .select({ id: whatsAppCommandRequests.id })
          .from(whatsAppCommandRequests)
          .where(eq(whatsAppCommandRequests.companyId, companyId))
        expect(rows).toHaveLength(2)
      })
    },
  )

  testWithPostgres('código de pedido expirado volta a ficar livre', async () => {
    await withDisposableDatabase(async ({ db }) => {
      const { companyId, repository, userId } = await seed(db, codes('AAAA'))
      const first = await open(repository, {
        companyId,
        userId,
        groupJid: GROUP_A,
        phone: PHONE_ANA,
      })
      const second = await open(repository, {
        companyId,
        userId,
        groupJid: GROUP_A,
        phone: PHONE_ANA,
      })

      expect(second.shortCode).toBe('AAAA')
      expect((await repository.findById({ companyId, id: first.id }))?.status).toBe('expired')
    })
  })
})

describe('pedido do grupo do escritório — leituras', () => {
  testWithPostgres(
    'findByShortCode filtra o grupo e devolve o mais recente de qualquer status',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const { companyId, repository, userId } = await seed(db, codes('AAAA'))
        const old = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_A,
          phone: PHONE_ANA,
        })
        // O índice é por empresa: o grupo B só reusa o AAAA depois que o pedido do grupo A deixa de estar aberto.
        await repository.markExpired({
          companyId,
          id: old.id,
          now: new Date(Date.now() + 60 * MINUTE_MS),
        })
        const other = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_B,
          phone: PHONE_BIA,
        })
        expect(other.shortCode).toBe('AAAA')

        const inB = await repository.findByShortCode({ code: 'AAAA', companyId, groupJid: GROUP_B })
        const inA = await repository.findByShortCode({ code: 'AAAA', companyId, groupJid: GROUP_A })

        expect(inB?.id).toBe(other.id)
        expect(inA?.id).toBe(old.id)
        expect(inA?.status).toBe('expired')
        expect(
          await repository.findByShortCode({ code: 'ZZZZ', companyId, groupJid: GROUP_A }),
        ).toBeUndefined()
        expect(
          await repository.findByShortCode({
            code: 'AAAA',
            companyId: crypto.randomUUID(),
            groupJid: GROUP_B,
          }),
        ).toBeUndefined()
      })
    },
  )

  testWithPostgres(
    'findByShortCode: dois pedidos com o mesmo código no grupo, vence o mais recente',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const { companyId, repository, userId } = await seed(db, codes('AAAA'))
        const first = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_A,
          phone: PHONE_ANA,
        })
        const second = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_A,
          phone: PHONE_ANA,
        })

        expect(first.id).not.toBe(second.id)
        expect(
          (await repository.findByShortCode({ code: 'AAAA', companyId, groupJid: GROUP_A }))?.id,
        ).toBe(second.id)
      })
    },
  )

  testWithPostgres('findOpenOfficeRequestByRequester respeita o TTL da prévia', async () => {
    await withDisposableDatabase(async ({ db }) => {
      const { companyId, repository, userId } = await seed(db, codes('AAAA'))
      const request = await open(repository, {
        companyId,
        userId,
        groupJid: GROUP_A,
        phone: PHONE_ANA,
      })
      const lookup = { companyId, groupJid: GROUP_A, phone: PHONE_ANA }

      expect(
        (await repository.findOpenOfficeRequestByRequester({ ...lookup, now: new Date() }))?.id,
      ).toBe(request.id)
      expect(
        await repository.findOpenOfficeRequestByRequester({
          ...lookup,
          now: request.expiresAt,
        }),
      ).toBeUndefined()
      expect(
        await repository.findOpenOfficeRequestByRequester({
          ...lookup,
          now: new Date(),
          phone: PHONE_BIA,
        }),
      ).toBeUndefined()
      expect(
        await repository.findOpenOfficeRequestByRequester({
          ...lookup,
          groupJid: GROUP_B,
          now: new Date(),
        }),
      ).toBeUndefined()
    })
  })

  testWithPostgres(
    'findOpenOfficeRequestByRequester vê a oferta de fatura dentro do prazo',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const { companyId, repository, userId } = await seed(db, codes('AAAA'))
        const request = await open(repository, {
          companyId,
          userId,
          groupJid: GROUP_A,
          phone: PHONE_ANA,
        })
        const now = new Date()
        await db
          .update(whatsAppCommandRequests)
          .set({
            billingOfferExpiresAt: new Date(now.getTime() + 60 * MINUTE_MS),
            billingOfferStatus: 'offered',
            confirmedAt: now,
            status: 'dispatched',
          })
          .where(eq(whatsAppCommandRequests.id, request.id))
        const lookup = { companyId, groupJid: GROUP_A, phone: PHONE_ANA }

        // 20 min depois: a prévia já venceu (15 min), a oferta (60 min) não.
        expect(
          (
            await repository.findOpenOfficeRequestByRequester({
              ...lookup,
              now: new Date(now.getTime() + 20 * MINUTE_MS),
            })
          )?.id,
        ).toBe(request.id)
        expect(
          await repository.findOpenOfficeRequestByRequester({
            ...lookup,
            now: new Date(now.getTime() + 61 * MINUTE_MS),
          }),
        ).toBeUndefined()
      })
    },
  )
})

describe('pedido de comando — regressão da 144', () => {
  testWithPostgres(
    'createPreview sem origem continua meta_direct, sem grupo, telefone nem código',
    async () => {
      await withDisposableDatabase(async ({ db }) => {
        const { companyId, repository, userId } = await seed(db, codes('AAAA'))

        const request = await repository.createPreview({
          actorUserId: userId,
          classification: [{ classification: { output: 'cte' }, documentId: crypto.randomUUID() }],
          companyId,
          expiresAt: new Date(Date.now() + 15 * MINUTE_MS),
          id: crypto.randomUUID(),
          kind: 'document_issuance',
          previewSha256: HASH,
          selection: [crypto.randomUUID()],
        })

        expect(request?.channel).toBe('meta_direct')
        expect(request?.groupJid).toBeUndefined()
        expect(request?.requesterPhone).toBeUndefined()
        expect(request?.shortCode).toBeUndefined()
        expect(request?.billingOfferStatus).toBeUndefined()
      })
    },
  )

  testWithPostgres('sem membership o pedido do grupo também não nasce', async () => {
    await withDisposableDatabase(async ({ db }) => {
      const { companyId, repository } = await seed(db, codes('AAAA'))
      const outsider = crypto.randomUUID()
      await db.insert(identityUsers).values({ id: outsider })

      expect(
        await repository.createPreview({
          actorUserId: outsider,
          classification: [],
          companyId,
          expiresAt: new Date(Date.now() + 15 * MINUTE_MS),
          id: crypto.randomUUID(),
          kind: 'document_issuance',
          origin: { channel: 'evolution_group', groupJid: GROUP_A, requesterPhone: PHONE_ANA },
          previewSha256: HASH,
          selection: [],
        }),
      ).toBeUndefined()
    })
  })
})

async function open(
  repository: DrizzleWhatsAppCommandRepository,
  input: {
    readonly companyId: string
    readonly groupJid: string
    readonly phone: string
    readonly userId: string
  },
) {
  const request = await repository.createPreview({
    actorUserId: input.userId,
    classification: [{ classification: { output: 'cte' }, documentId: crypto.randomUUID() }],
    companyId: input.companyId,
    expiresAt: new Date(Date.now() + 15 * MINUTE_MS),
    id: crypto.randomUUID(),
    kind: 'document_issuance',
    origin: {
      channel: 'evolution_group',
      groupJid: input.groupJid,
      requesterPhone: input.phone,
    },
    previewSha256: HASH,
    selection: [crypto.randomUUID()],
  })
  if (request === undefined) throw new Error('preview expected')
  return request
}

async function seed(db: TestDatabase['db'], generator: { readonly generate: () => string }) {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  await db.insert(companies).values({ id: companyId, status: 'active' })
  await db.insert(identityUsers).values({ id: userId })
  await db.insert(userCompanyMemberships).values({ companyId, userId })
  const repository = new DrizzleWhatsAppCommandRepository(db, {
    generateShortCode: generator.generate,
  })
  return { companyId, repository, userId }
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_officegrp',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) => createDrizzleProvider({ connection: connectionString }),
    operation,
  })
}
