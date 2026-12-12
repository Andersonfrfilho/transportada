/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.2, contra Postgres real: a origem do lote e da fatura criados pelo grupo; lote do canal Meta, documento sem
 * pedido e documento de outra empresa não têm origem; com dois pedidos para o mesmo documento vale o mais recente; o nome
 * do grupo vem do cadastro da empresa e, sem cadastro, é o nome genérico (nunca o jid).
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq } from 'drizzle-orm'

import { runAllDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  officeWhatsappGroups,
  userCompanyMemberships,
  whatsAppCommandDocuments,
  whatsAppCommandRequests,
} from '../../src/database/database.schema.js'
import { createReadWhatsAppCommandOriginUseCase } from '../../src/whatsapp-commands/application/whatsapp-command-origin.use-case.js'
import { createDrizzleWhatsAppCommandOriginRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-whatsapp-command-origin.repository.js'
import {
  type Database,
  GROUP_JID,
  PHONE_ANA,
  PHONE_BIA,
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
  const name = `transportada_355_t52_${crypto.randomUUID().replaceAll('-', '')}`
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

async function seedRequest(
  db: Database,
  input: {
    readonly channel: 'evolution_group' | 'meta_direct'
    readonly companyId: string
    readonly createdAt?: Date
    readonly documentId: string
    readonly documentKind: 'billing_invoice' | 'cte_batch'
    readonly phone?: string
    readonly userId: string
  },
): Promise<void> {
  const [membership] = await db
    .select({ id: userCompanyMemberships.id })
    .from(userCompanyMemberships)
    .where(
      and(
        eq(userCompanyMemberships.companyId, input.companyId),
        eq(userCompanyMemberships.userId, input.userId),
      ),
    )
  const requestId = crypto.randomUUID()
  await db.insert(whatsAppCommandRequests).values({
    actorUserId: input.userId,
    channel: input.channel,
    classification: [],
    companyId: input.companyId,
    ...(input.createdAt === undefined ? {} : { createdAt: input.createdAt }),
    expiresAt: new Date(Date.now() + 3_600_000),
    id: requestId,
    kind: 'document_issuance',
    membershipId: membership?.id ?? '',
    previewSha256: 'a'.repeat(64),
    selection: [],
    status: 'previewed',
    ...(input.channel === 'evolution_group'
      ? { groupJid: GROUP_JID, requesterPhone: input.phone ?? PHONE_ANA }
      : {}),
  })
  await db.insert(whatsAppCommandDocuments).values({
    companyId: input.companyId,
    documentId: input.documentId,
    documentKind: input.documentKind,
    groupKey: 'g',
    idempotencyKey: `idem-${requestId}`.padEnd(16, 'x'),
    requestId,
    status: 'issued',
  })
}

describe('a origem do pedido pelo WhatsApp contra o banco (spec 355 T5.2)', () => {
  testWithPostgres(
    'lote e fatura do grupo têm origem; Meta, sem pedido e outra empresa não',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const other = await seedWorld(db)
      await db.insert(officeWhatsappGroups).values({
        companyId: world.companyId,
        createdByUserId: world.userId,
        enabled: true,
        groupJid: GROUP_JID,
        groupName: 'Escritório — CT-e',
        responsibleUserId: world.userId,
      })
      const batchId = crypto.randomUUID()
      const invoiceId = crypto.randomUUID()
      const metaBatchId = crypto.randomUUID()
      const otherBatchId = crypto.randomUUID()
      await seedRequest(db, {
        ...world,
        channel: 'evolution_group',
        documentId: batchId,
        documentKind: 'cte_batch',
      })
      await seedRequest(db, {
        ...world,
        channel: 'evolution_group',
        documentId: invoiceId,
        documentKind: 'billing_invoice',
      })
      await seedRequest(db, {
        ...world,
        channel: 'meta_direct',
        documentId: metaBatchId,
        documentKind: 'cte_batch',
      })
      await seedRequest(db, {
        ...other,
        channel: 'evolution_group',
        documentId: otherBatchId,
        documentKind: 'cte_batch',
      })
      const read = createReadWhatsAppCommandOriginUseCase({
        repository: createDrizzleWhatsAppCommandOriginRepository(db),
      })

      for (const [documentKind, documentId] of [
        ['cte_batch', batchId],
        ['billing_invoice', invoiceId],
      ] as const) {
        const origin = await read({ companyId: world.companyId, documentId, documentKind })
        expect(origin).toMatchObject({
          channel: 'evolution_group',
          groupName: 'Escritório — CT-e',
          requesterPhone: PHONE_ANA,
        })
        expect(JSON.stringify(origin)).not.toContain(GROUP_JID)
        expect(Number.isNaN(Date.parse(origin?.requestedAt ?? ''))).toBe(false)
      }
      expect(
        await read({
          companyId: world.companyId,
          documentId: metaBatchId,
          documentKind: 'cte_batch',
        }),
      ).toBeNull()
      expect(
        await read({
          companyId: world.companyId,
          documentId: crypto.randomUUID(),
          documentKind: 'cte_batch',
        }),
      ).toBeNull()
      expect(
        await read({
          companyId: world.companyId,
          documentId: otherBatchId,
          documentKind: 'cte_batch',
        }),
      ).toBeNull()
      expect(
        await read({
          companyId: world.companyId,
          documentId: batchId,
          documentKind: 'billing_invoice',
        }),
      ).toBeNull()
    },
  )

  testWithPostgres(
    'dois pedidos para o mesmo documento: vale o mais recente; sem cadastro, nome genérico',
    async () => {
      const db = requireDatabase()
      const world = await seedWorld(db)
      const batchId = crypto.randomUUID()
      await seedRequest(db, {
        ...world,
        channel: 'evolution_group',
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
        documentId: batchId,
        documentKind: 'cte_batch',
        phone: PHONE_ANA,
      })
      await seedRequest(db, {
        ...world,
        channel: 'evolution_group',
        createdAt: new Date('2026-12-02T10:00:00.000Z'),
        documentId: batchId,
        documentKind: 'cte_batch',
        phone: PHONE_BIA,
      })
      const read = createReadWhatsAppCommandOriginUseCase({
        repository: createDrizzleWhatsAppCommandOriginRepository(db),
      })

      const origin = await read({
        companyId: world.companyId,
        documentId: batchId,
        documentKind: 'cte_batch',
      })

      expect(origin).toEqual({
        channel: 'evolution_group',
        groupName: 'grupo do WhatsApp',
        requestedAt: '2026-12-02T10:00:00.000Z',
        requesterPhone: PHONE_BIA,
      })
    },
  )
})
