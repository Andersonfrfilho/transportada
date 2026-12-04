/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7/T6.8 — o tempo por etapa da ocorrência e o tempo no cliente contra Postgres: média por tipo só
 * com as duas pontas da etapa, primeira resolução pela ordem de gravação (`seq`), resposta automática e conversa
 * do motorista fora da conta, e nada do contratante vizinho. No cliente: média, mediana, entregas acima de 1 h,
 * par sem ponta ou invertido fora, e `recordedTogether` fora da conta, contado à parte.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { and, eq } from 'drizzle-orm'

import { resolveContractorDeliveryPeriod } from '../../src/contractor-portal/domain/contractor-delivery-period.policy.js'
import { listContractorOccurrences } from '../../src/contractor-portal/infrastructure/contractor-occurrence.query.js'
import { summarizeContractorOccurrenceStages } from '../../src/contractor-portal/infrastructure/contractor-occurrence-stage.query.js'
import { summarizeContractorRecipientDwell } from '../../src/contractor-portal/infrastructure/contractor-recipient-dwell.query.js'
import { nfeDocuments } from '../../src/database/nfe.schema.js'
import {
  occurrenceConversationMessages,
  occurrenceConversations,
  tripOccurrenceResolutionEvents,
} from '../../src/database/occurrence-conversation.schema.js'
import {
  companyOccurrenceTypes,
  tripDocumentOccurrences,
  tripDocuments,
  tripOccurrenceCases,
  tripStopEvents,
} from '../../src/database/trip.schema.js'
import {
  NEIGHBOR_TAX_ID,
  openSharedWorldDatabase,
  seedPortalWorld,
  type PortalWorld,
  type SharedWorldDatabase,
  type WorldNote,
} from '../fixtures/contractor-portal-world.fixture.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

const NOW = new Date('2026-12-02T12:00:00.000Z')
const AURORA = { city: 'Campinas', recipientName: 'Mercado Aurora', recipientTax: '11111111000191' }
const SOL = { city: 'Campinas', recipientName: 'Padaria Sol', recipientTax: '22222222000192' }
const LUA = { city: 'Campinas', recipientName: 'Loja Lua', recipientTax: '33333333000193' }
const ISSUED_AT = '2026-11-05T06:00:00Z'
const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS

/** O número de cada nota é `97NNNN` pelo índice. */
const NOTES: readonly WorldNote[] = [
  { ...AURORA, issuedAt: ISSUED_AT },
  { ...AURORA, issuedAt: ISSUED_AT },
  { ...SOL, issuedAt: ISSUED_AT },
  { ...SOL, issuedAt: ISSUED_AT },
  { ...LUA, issuedAt: ISSUED_AT },
  { ...LUA, issuedAt: ISSUED_AT },
  { ...LUA, issuedAt: ISSUED_AT },
  {
    city: 'Manaus',
    emitterTax: NEIGHBOR_TAX_ID,
    issuedAt: ISSUED_AT,
    recipientName: 'Cliente do Vizinho',
    recipientTax: '99999999000199',
    state: 'AM',
  },
  { ...AURORA, issuedAt: ISSUED_AT },
  { ...AURORA, issuedAt: ISSUED_AT },
  { ...AURORA, issuedAt: ISSUED_AT },
  {
    city: 'Manaus',
    emitterTax: NEIGHBOR_TAX_ID,
    issuedAt: ISSUED_AT,
    recipientName: 'Cliente do Vizinho',
    recipientTax: '99999999000199',
    state: 'AM',
  },
  { ...AURORA, issuedAt: ISSUED_AT },
]
const NUMBER = (index: number) => `97${String(index).padStart(4, '0')}`

let shared: SharedWorldDatabase | undefined
let world: PortalWorld

function at(isoDate: string, offsetMs = 0): Date {
  return new Date(new Date(isoDate).getTime() + offsetMs)
}

async function findLink(index: number) {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  const [link] = await db
    .select({ stopId: tripDocuments.stopId, tripDocumentId: tripDocuments.id })
    .from(tripDocuments)
    .innerJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, tripDocuments.companyId),
        eq(nfeDocuments.id, tripDocuments.nfeDocumentId),
      ),
    )
    .where(and(eq(nfeDocuments.companyId, world.companyId), eq(nfeDocuments.number, NUMBER(index))))
  if (link === undefined || link.stopId === null) throw new Error(`nota ${index} sem parada`)

  return { stopId: link.stopId, tripDocumentId: link.tripDocumentId }
}

type StopEventSeed = {
  readonly arrivedAt?: Date
  readonly arrivedTogether?: boolean
  readonly deliveredAt?: Date
  readonly deliveredTogether?: boolean
}

async function seedStopEvents(index: number, seed: StopEventSeed): Promise<void> {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  const { stopId, tripDocumentId } = await findLink(index)
  const base = { actorUserId: world.context.userId, companyId: world.companyId, stopId }
  if (seed.arrivedAt !== undefined) {
    await db.insert(tripStopEvents).values({
      ...base,
      kind: 'arrived',
      occurredAt: seed.arrivedAt,
      recordedTogether: seed.arrivedTogether ?? false,
    })
  }
  if (seed.deliveredAt !== undefined) {
    await db.insert(tripStopEvents).values({
      ...base,
      kind: 'delivered',
      occurredAt: seed.deliveredAt,
      recordedTogether: seed.deliveredTogether ?? false,
      tripDocumentId,
    })
  }
}

async function seedDwell(): Promise<void> {
  const start = '2026-11-10T10:00:00Z'
  await seedStopEvents(0, { arrivedAt: at(start), deliveredAt: at(start, 30 * MINUTE_MS) })
  await seedStopEvents(1, { arrivedAt: at(start), deliveredAt: at(start, 2 * HOUR_MS) })
  await seedStopEvents(2, { arrivedAt: at(start), deliveredAt: at(start, 10 * MINUTE_MS) })
  // Chegada e baixa gravadas juntas: intervalo zero por construção, fora da conta.
  await seedStopEvents(3, {
    arrivedAt: at(start),
    arrivedTogether: true,
    deliveredAt: at(start),
    deliveredTogether: true,
  })
  await seedStopEvents(4, { deliveredAt: at(start, HOUR_MS) })
  await seedStopEvents(5, { arrivedAt: at(start) })
  // Baixa retroativa antes da chegada: dwell negativo, fora.
  await seedStopEvents(6, { arrivedAt: at(start, HOUR_MS), deliveredAt: at(start) })
  await seedStopEvents(7, { arrivedAt: at(start), deliveredAt: at(start, 500 * MINUTE_MS) })
}

const OCCURRENCE_CREATED_AT = '2026-11-12T10:00:00Z'

async function seedOccurrence(input: {
  readonly createdAt?: string
  readonly index: number
  readonly typeId: string
}): Promise<string> {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  const { tripDocumentId } = await findLink(input.index)
  const id = crypto.randomUUID()
  const createdAt = new Date(input.createdAt ?? OCCURRENCE_CREATED_AT)
  await db.insert(tripDocumentOccurrences).values({
    actorUserId: world.context.userId,
    companyId: world.companyId,
    createdAt,
    id,
    occurrenceTypeId: input.typeId,
    stage: 'delivery',
    tripDocumentId,
  })
  await db.insert(tripOccurrenceCases).values({
    companyId: world.companyId,
    occurrenceId: id,
    openedAt: createdAt,
    redeliveryPolicy: 'allowed',
    status: 'awaiting_contractor',
  })

  return id
}

async function decide(occurrenceId: string, decidedAt: Date): Promise<void> {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  await db
    .update(tripOccurrenceCases)
    .set({
      decidedAt,
      decidedByUserId: world.context.userId,
      decisionKind: 'goods_paid',
      status: 'decided',
    })
    .where(eq(tripOccurrenceCases.occurrenceId, occurrenceId))
}

async function resolve(occurrenceId: string, createdAt: Date): Promise<void> {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  await db.insert(tripOccurrenceResolutionEvents).values({
    actorKind: 'internal',
    actorUserId: world.context.userId,
    companyId: world.companyId,
    createdAt,
    documentOccurrenceId: occurrenceId,
    kind: 'resolved',
    note: 'ok',
  })
}

async function seedConversation(
  occurrenceId: string,
  participant: 'contractor' | 'driver',
): Promise<string> {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  const driverUserId = crypto.randomUUID()
  if (participant === 'driver') {
    const { identityUsers } = await import('../../src/database/database.schema.js')
    await db.insert(identityUsers).values({ id: driverUserId, status: 'active' })
  }
  const [conversation] = await db
    .insert(occurrenceConversations)
    .values({
      companyId: world.companyId,
      occurrenceId,
      occurrenceKind: 'document',
      participant,
      ...(participant === 'contractor'
        ? {
            contractorId: await findContractorId(),
            publicRef: crypto.randomUUID().replaceAll('-', ''),
          }
        : { driverUserId }),
    })
    .returning({ id: occurrenceConversations.id })
  if (conversation === undefined) throw new Error('conversation')

  return conversation.id
}

async function findContractorId(): Promise<string> {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  const { contractors } = await import('../../src/database/database.schema.js')
  const [row] = await db
    .select({ id: contractors.id })
    .from(contractors)
    .where(eq(contractors.companyId, world.companyId))
  if (row === undefined) throw new Error('contractor')

  return row.id
}

async function sendMessage(input: {
  readonly automatic: boolean
  readonly conversationId: string
  readonly createdAt: Date
  readonly direction: 'inbound' | 'outbound'
}): Promise<void> {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  await db.insert(occurrenceConversationMessages).values({
    authorUserId: input.automatic ? null : world.context.userId,
    automatic: input.automatic,
    bodyText: 'resposta',
    channel: 'portal',
    companyId: world.companyId,
    conversationId: input.conversationId,
    createdAt: input.createdAt,
    direction: input.direction,
    status: input.direction === 'outbound' ? 'delivered' : null,
  })
}

async function seedOccurrences(): Promise<void> {
  const { db } =
    shared?.database ??
    (() => {
      throw new Error('database')
    })()
  const typeIds = { damage: crypto.randomUUID(), shortage: crypto.randomUUID() }
  for (const [name, id] of [
    ['Avaria', typeIds.damage],
    ['Falta', typeIds.shortage],
  ] as const) {
    await db.insert(companyOccurrenceTypes).values({
      active: true,
      companyId: world.companyId,
      id: id,
      name,
      notifies: false,
      redeliveryPolicy: 'allowed',
      stage: 'delivery',
    })
  }
  const created = at(OCCURRENCE_CREATED_AT)

  const first = await seedOccurrence({ index: 8, typeId: typeIds.damage })
  const contractorChat = await seedConversation(first, 'contractor')
  // O aviso automático à contratante (saída, 1 min) não é resposta; a resposta dela é a primeira ENTRADA (2 h), e a
  // segunda (5 h) não vale.
  await sendMessage({
    automatic: true,
    conversationId: contractorChat,
    createdAt: at(OCCURRENCE_CREATED_AT, MINUTE_MS),
    direction: 'outbound',
  })
  await sendMessage({
    automatic: false,
    conversationId: contractorChat,
    createdAt: at(OCCURRENCE_CREATED_AT, 2 * HOUR_MS),
    direction: 'inbound',
  })
  await sendMessage({
    automatic: false,
    conversationId: contractorChat,
    createdAt: at(OCCURRENCE_CREATED_AT, 5 * HOUR_MS),
    direction: 'inbound',
  })
  await decide(first, new Date(created.getTime() + 24 * HOUR_MS))
  // Duas resoluções: vale a primeira gravada (menor seq), mesmo com `created_at` mais tarde.
  await resolve(first, new Date(created.getTime() + 72 * HOUR_MS))
  await resolve(first, new Date(created.getTime() + 48 * HOUR_MS))

  const second = await seedOccurrence({ index: 9, typeId: typeIds.damage })
  await resolve(second, new Date(created.getTime() + 30 * MINUTE_MS))
  // Mensagem na conversa do motorista é interna: não conta como resposta da contratante.
  const driverChat = await seedConversation(second, 'driver')
  await sendMessage({
    automatic: false,
    conversationId: driverChat,
    createdAt: at(OCCURRENCE_CREATED_AT, MINUTE_MS),
    direction: 'inbound',
  })

  await seedOccurrence({ index: 10, typeId: typeIds.shortage })
  // Fora do período: nunca entra.
  const old = await seedOccurrence({
    createdAt: '2026-10-01T10:00:00Z',
    index: 12,
    typeId: typeIds.damage,
  })
  await resolve(old, at('2026-10-01T10:00:00Z', MINUTE_MS))
  // Do contratante vizinho: o mesmo tipo, mil minutos; não pode puxar a média.
  const neighbor = await seedOccurrence({ index: 11, typeId: typeIds.damage })
  const neighborChat = await seedConversation(neighbor, 'driver')
  await sendMessage({
    automatic: false,
    conversationId: neighborChat,
    createdAt: at(OCCURRENCE_CREATED_AT, 1000 * MINUTE_MS),
    direction: 'inbound',
  })
  await decide(neighbor, new Date(created.getTime() + 1000 * MINUTE_MS))
  await resolve(neighbor, new Date(created.getTime() + 1000 * MINUTE_MS))
}

function input() {
  const period = resolveContractorDeliveryPeriod({ from: '2026-11-01', to: '2026-11-30' }, NOW)
  if (period === null) throw new Error('period')

  return { companyId: world.companyId, now: NOW, period, scope: world.scope }
}

describe('tempo por etapa e tempo no cliente contra Postgres (spec 354 T6.7/T6.8)', () => {
  beforeAll(async () => {
    if (databaseUrl === undefined) return
    shared = await openSharedWorldDatabase(databaseUrl, 'transportada_354_timing')
    world = await seedPortalWorld(shared.database, NOTES)
    await seedDwell()
    await seedOccurrences()
  }, 120_000)

  afterAll(async () => {
    await shared?.close()
  })

  testWithPostgres(
    'etapa da ocorrência: média por tipo, só com as duas pontas, primeira resolução por seq',
    async () => {
      const result = await summarizeContractorOccurrenceStages(
        shared?.database.db as never,
        input(),
      )

      expect(result.types.find((type) => type.typeName === 'Avaria')?.stages).toEqual([
        { averageMinutes: 120, samples: 1, stage: 'firstResponse' },
        // Sem retorno da contratante entregue ao motorista (o `resolved` do escritório não é "entregue").
        { averageMinutes: null, samples: 0, stage: 'deliveredToDriver' },
        { averageMinutes: 1440, samples: 1, stage: 'decision' },
        // (72 h da primeira gravada + 30 min) / 2: a primeira por seq vale, não a de menor created_at.
        { averageMinutes: 2175, samples: 2, stage: 'resolution' },
      ])
    },
  )

  testWithPostgres(
    'etapa da ocorrência: tipo sem amostra lista as quatro etapas nulas, e o vizinho nunca entra',
    async () => {
      const result = await summarizeContractorOccurrenceStages(
        shared?.database.db as never,
        input(),
      )

      expect(result.types.find((type) => type.typeName === 'Falta')?.stages).toEqual([
        { averageMinutes: null, samples: 0, stage: 'firstResponse' },
        { averageMinutes: null, samples: 0, stage: 'deliveredToDriver' },
        { averageMinutes: null, samples: 0, stage: 'decision' },
        { averageMinutes: null, samples: 0, stage: 'resolution' },
      ])
      expect(JSON.stringify(result)).not.toContain('16.')
      // Se o vizinho (1000 min) entrasse, a decisão deixaria de ser 1440 exato.
      expect(result.types.find((type) => type.typeName === 'Avaria')?.stages[2]?.samples).toBe(1)
    },
  )

  testWithPostgres(
    'ocorrência em aberto: conta só as sem resolução, com a idade média até o relógio injetado',
    async () => {
      const result = await summarizeContractorOccurrenceStages(
        shared?.database.db as never,
        input(),
      )
      const openedAt = at(OCCURRENCE_CREATED_AT).getTime()
      const expectedAge = Math.round((NOW.getTime() - openedAt) / MINUTE_MS)

      const damage = result.types.find((type) => type.typeName === 'Avaria')
      const shortage = result.types.find((type) => type.typeName === 'Falta')
      expect([damage?.openCount, damage?.openAverageAgeMinutes]).toEqual([0, null])
      expect([shortage?.openCount, shortage?.openAverageAgeMinutes]).toEqual([1, expectedAge])
      // Só a Avaria teve aviso de saída na conversa da contratante; a Falta nunca passou por ela.
      expect([damage?.contractorSentCount, shortage?.contractorSentCount]).toEqual([1, 0])
      expect(result.overall.contractorSentCount).toBe(1)
    },
  )

  testWithPostgres(
    'agregado geral: soma as ocorrências de todos os tipos, ponderado pelas amostras',
    async () => {
      const result = await summarizeContractorOccurrenceStages(
        shared?.database.db as never,
        input(),
      )

      // Resolução: só Avaria tem amostra (2); a Falta aberta não puxa a média nem entra na contagem.
      expect(result.overall.stages).toEqual([
        { averageMinutes: 120, samples: 1, stage: 'firstResponse' },
        // Sem retorno da contratante entregue ao motorista (o `resolved` do escritório não é "entregue").
        { averageMinutes: null, samples: 0, stage: 'deliveredToDriver' },
        { averageMinutes: 1440, samples: 1, stage: 'decision' },
        { averageMinutes: 2175, samples: 2, stage: 'resolution' },
      ])
      expect(result.overall.openCount).toBe(1)
    },
  )

  testWithPostgres(
    'detalhe da ocorrência: carimbos de 1ª resposta e resolução só das ocorrências do recorte',
    async () => {
      const list = await listContractorOccurrences(shared?.database.db as never, {
        companyId: world.companyId,
        limit: 50,
        scope: world.scope,
      })
      const withReply = list.filter((item) => item.firstResponseAt !== null)

      // Só a primeira resposta da contratante (entrada, 2 h) vale, em ISO UTC; a do motorista e o aviso automático não viram carimbo.
      expect(withReply.map((item) => item.firstResponseAt)).toEqual([
        at(OCCURRENCE_CREATED_AT, 2 * HOUR_MS).toISOString(),
      ])
      // Primeira resolução por seq (72 h gravada antes da de 48 h).
      expect(list.find((item) => item.firstResponseAt !== null)?.resolvedAt).toBe(
        at(OCCURRENCE_CREATED_AT, 72 * HOUR_MS).toISOString(),
      )
      // O vizinho (1000 min de resposta do motorista e de resolução) nunca aparece com carimbo.
      expect(JSON.stringify(list)).not.toContain(
        at(OCCURRENCE_CREATED_AT, 1000 * MINUTE_MS).toISOString(),
      )
    },
  )

  testWithPostgres(
    'primeira resposta: só a primeira mensagem de ENTRADA da conversa da contratante',
    async () => {
      const result = await summarizeContractorOccurrenceStages(
        shared?.database.db as never,
        input(),
      )
      const damage = result.types.find((type) => type.typeName === 'Avaria')

      // O aviso automático (saída, 1 min) e a mensagem do motorista (1 min) ficam de fora: a amostra é a resposta de 2 h, uma só.
      expect(damage?.stages[0]).toEqual({ averageMinutes: 120, samples: 1, stage: 'firstResponse' })
    },
  )

  testWithPostgres(
    'tempo no cliente: média, mediana, entregas acima de 1 h, do mais lento ao mais rápido',
    async () => {
      const result = await summarizeContractorRecipientDwell(shared?.database.db as never, input())

      expect(result.rows).toEqual([
        {
          averageMinutes: 75,
          deliveries: 2,
          label: 'Mercado Aurora',
          medianMinutes: 75,
          overOneHour: 1,
        },
        {
          averageMinutes: 10,
          deliveries: 1,
          label: 'Padaria Sol',
          medianMinutes: 10,
          overOneHour: 0,
        },
      ])
      expect(result.recipientTotal).toBe(2)
    },
  )

  testWithPostgres(
    'tempo no cliente: recordedTogether fica de fora e é contado à parte; sem ponta ou invertido, fora',
    async () => {
      const result = await summarizeContractorRecipientDwell(shared?.database.db as never, input())

      expect(result.recordedTogether).toBe(1)
      expect(result.rows.map((row) => row.label)).not.toContain('Loja Lua')
      expect(result.rows.map((row) => row.label)).not.toContain('Cliente do Vizinho')
    },
  )

  testWithPostgres(
    'tempo no cliente: destinatário de outro contratante nunca aparece, nem o documento',
    async () => {
      const result = await summarizeContractorRecipientDwell(shared?.database.db as never, input())

      expect(JSON.stringify(result)).not.toContain('Vizinho')
      expect(JSON.stringify(result)).not.toContain('99999999000199')
      expect(JSON.stringify(result)).not.toContain('11111111000191')
    },
  )
})
