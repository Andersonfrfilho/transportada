/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.15 — a mesma ocorrência conta igual no KPI "Ocorrências em aberto" do resumo, no bloco por tipo, nas
 * etapas e na listagem do portal contra Postgres: só vale a ocorrência com tratativa visível ao portal, dentro do
 * período e do escopo do contratante; aberta é a que o andamento (último evento por `seq`) não deu como resolvida.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { and, eq } from 'drizzle-orm'

import { resolveContractorDeliveryPeriod } from '../../src/contractor-portal/domain/contractor-delivery-period.policy.js'
import {
  countContractorOpenOccurrences,
  listContractorOccurrences,
  summarizeContractorOccurrencesByType,
} from '../../src/contractor-portal/infrastructure/contractor-occurrence.query.js'
import { summarizeContractorOccurrenceStages } from '../../src/contractor-portal/infrastructure/contractor-occurrence-stage.query.js'
import { nfeDocuments } from '../../src/database/nfe.schema.js'
import { tripOccurrenceResolutionEvents } from '../../src/database/occurrence-conversation.schema.js'
import {
  companyOccurrenceTypes,
  tripDocumentOccurrences,
  tripDocuments,
  tripOccurrenceCases,
} from '../../src/database/trip.schema.js'
import type { TripOccurrenceCaseStatus } from '../../src/database/trip.schema.js'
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
const IN_PERIOD = '2026-11-12T10:00:00Z'
const BEFORE_PERIOD = '2026-10-01T10:00:00Z'
const AURORA = { city: 'Campinas', recipientName: 'Mercado Aurora', recipientTax: '11111111000191' }
const ISSUED_AT = '2026-11-05T06:00:00Z'

const NOTES: readonly WorldNote[] = [
  ...Array.from({ length: 6 }, () => ({ ...AURORA, issuedAt: ISSUED_AT })),
  {
    city: 'Manaus',
    emitterTax: NEIGHBOR_TAX_ID,
    issuedAt: ISSUED_AT,
    recipientName: 'Cliente do Vizinho',
    recipientTax: '99999999000199',
    state: 'AM',
  },
]
const NUMBER = (index: number) => `97${String(index).padStart(4, '0')}`

let shared: SharedWorldDatabase | undefined
let world: PortalWorld
const typeIds = {
  damage: crypto.randomUUID(),
  extension: crypto.randomUUID(),
  inactive: crypto.randomUUID(),
}
const seeded = new Map<string, string>()

function seededId(key: string): string {
  const id = seeded.get(key)
  if (id === undefined) throw new Error(`seeded occurrence missing: ${key}`)

  return id
}

function database() {
  if (shared === undefined) throw new Error('database')

  return shared.database.db
}

async function seedOccurrence(input: {
  readonly caseStatus: TripOccurrenceCaseStatus | null
  readonly createdAt?: string
  readonly index: number
  readonly label: string
  readonly resolved?: boolean
  readonly typeId: string
}): Promise<void> {
  const db = database()
  const [link] = await db
    .select({ tripDocumentId: tripDocuments.id })
    .from(tripDocuments)
    .innerJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, tripDocuments.companyId),
        eq(nfeDocuments.id, tripDocuments.nfeDocumentId),
      ),
    )
    .where(
      and(
        eq(nfeDocuments.companyId, world.companyId),
        eq(nfeDocuments.number, NUMBER(input.index)),
      ),
    )
  if (link === undefined) throw new Error(`nota ${input.index}`)
  const id = crypto.randomUUID()
  const createdAt = new Date(input.createdAt ?? IN_PERIOD)
  await db.insert(tripDocumentOccurrences).values({
    actorUserId: world.context.userId,
    companyId: world.companyId,
    createdAt,
    id,
    occurrenceTypeId: input.typeId,
    stage: 'delivery',
    tripDocumentId: link.tripDocumentId,
  })
  seeded.set(input.label, id)
  if (input.caseStatus !== null) {
    await db.insert(tripOccurrenceCases).values({
      companyId: world.companyId,
      occurrenceId: id,
      openedAt: createdAt,
      redeliveryPolicy: 'allowed',
      status: input.caseStatus,
      ...(input.caseStatus === 'decided'
        ? {
            decidedAt: new Date(createdAt.getTime() + 3_600_000),
            decidedByUserId: world.context.userId,
            decisionKind: 'goods_paid' as const,
          }
        : {}),
    })
  }
  if (input.resolved === true) {
    await db.insert(tripOccurrenceResolutionEvents).values({
      actorKind: 'internal',
      actorUserId: world.context.userId,
      companyId: world.companyId,
      createdAt: new Date(createdAt.getTime() + 7_200_000),
      documentOccurrenceId: id,
      kind: 'resolved',
      note: 'ok',
    })
  }
}

async function seedAll(): Promise<void> {
  const db = database()
  for (const [name, id] of [
    ['Avaria', typeIds.damage],
    ['Prorrogação do boleto', typeIds.extension],
    ['Devolução', typeIds.inactive],
  ] as const) {
    await db.insert(companyOccurrenceTypes).values({
      // Só o tipo `Devolução` fica desativado: o portal não mostra ocorrência de tipo inativo (04/12/2026).
      active: id !== typeIds.inactive,
      companyId: world.companyId,
      id,
      name,
      notifies: false,
      redeliveryPolicy: 'allowed',
      stage: 'delivery',
    })
  }
  const extension = typeIds.extension
  await seedOccurrence({
    caseStatus: 'awaiting_contractor',
    index: 0,
    label: 'open',
    typeId: extension,
  })
  await seedOccurrence({
    caseStatus: 'awaiting_contractor',
    index: 1,
    label: 'resolved',
    resolved: true,
    typeId: extension,
  })
  // Sem tratativa o portal mostra (decisão do dono, 04/12/2026); com tratativa interna (`recorded`) não mostra nem conta.
  await seedOccurrence({ caseStatus: null, index: 2, label: 'no-case', typeId: extension })
  await seedOccurrence({
    caseStatus: 'recorded',
    index: 3,
    label: 'internal-case',
    typeId: extension,
  })
  await seedOccurrence({
    caseStatus: 'awaiting_contractor',
    createdAt: BEFORE_PERIOD,
    index: 4,
    label: 'before-period',
    typeId: extension,
  })
  // Decidida e ainda sem resolução: segue aberta pelo andamento.
  await seedOccurrence({
    caseStatus: 'decided',
    index: 5,
    label: 'decided-open',
    typeId: typeIds.damage,
  })
  await seedOccurrence({
    caseStatus: 'awaiting_contractor',
    index: 0,
    label: 'inactive-type',
    typeId: typeIds.inactive,
  })
  // Do contratante vizinho: nunca entra.
  await seedOccurrence({
    caseStatus: 'awaiting_contractor',
    index: 6,
    label: 'neighbor',
    typeId: extension,
  })
}

function period() {
  const resolved = resolveContractorDeliveryPeriod({ from: '2026-11-01', to: '2026-11-30' }, NOW)
  if (resolved === null) throw new Error('period')

  return resolved
}

describe('ocorrência em aberto: três leituras, um número (spec 354 T6.15)', () => {
  beforeAll(async () => {
    if (databaseUrl === undefined) return
    shared = await openSharedWorldDatabase(databaseUrl, 'transportada_354_open_occurrences')
    world = await seedPortalWorld(shared.database, NOTES)
    await seedAll()
  }, 120_000)

  afterAll(async () => {
    await shared?.close()
  })

  testWithPostgres('KPI, bloco por tipo e etapas contam as mesmas abertas', async () => {
    const { from, until } = period()
    const kpi = await countContractorOpenOccurrences(database() as never, {
      companyId: world.companyId,
      from,
      scope: world.scope,
      until,
    })
    const byType = await summarizeContractorOccurrencesByType(database() as never, {
      companyId: world.companyId,
      from,
      scope: world.scope,
      until,
    })
    const stages = await summarizeContractorOccurrenceStages(database() as never, {
      companyId: world.companyId,
      now: NOW,
      period: period(),
      scope: world.scope,
    })

    const openFromTypes = byType.reduce((sum, type) => sum + type.total - type.resolved, 0)
    expect([kpi, openFromTypes, stages.overall.openCount]).toEqual([3, 3, 3])
    expect(byType.find((type) => type.typeName === 'Prorrogação do boleto')).toMatchObject({
      resolved: 1,
      total: 3,
    })
    expect(byType.find((type) => type.typeName === 'Avaria')).toMatchObject({
      resolved: 0,
      total: 1,
    })
  })

  testWithPostgres(
    'a listagem do tipo no período traz as mesmas ocorrências do bloco',
    async () => {
      const { from, until } = period()
      const listed = await listContractorOccurrences(database() as never, {
        companyId: world.companyId,
        limit: 50,
        period: { from, until },
        scope: world.scope,
        typeName: 'Prorrogação do boleto',
      })

      expect(listed.map((item) => item.occurrenceId).sort()).toEqual(
        [seededId('open'), seededId('resolved'), seededId('no-case')].sort(),
      )
      expect(listed.filter((item) => item.resolvedAt === null)).toHaveLength(2)
      expect(listed.find((item) => item.occurrenceId === seededId('no-case'))?.caseStatus).toBe(
        'none',
      )
    },
  )

  testWithPostgres(
    'sem filtro a listagem segue a de sempre: visíveis, de qualquer período',
    async () => {
      const listed = await listContractorOccurrences(database() as never, {
        companyId: world.companyId,
        limit: 50,
        scope: world.scope,
      })

      expect(listed.map((item) => item.occurrenceId).sort()).toEqual(
        [
          seededId('open'),
          seededId('resolved'),
          seededId('no-case'),
          seededId('before-period'),
          seededId('decided-open'),
        ].sort(),
      )
    },
  )
})
