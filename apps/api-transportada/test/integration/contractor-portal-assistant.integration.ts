/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.2 — os respondedores do assistente contra Postgres: a busca por número olha o recorte inteiro (a nota
 * antiga, atrás de 101 mais novas, aparece), a nota de outro contratante responde igual à que não existe, as cidades
 * vêm só do recorte e casam por grafia, e cada lista usa a consulta do portal com o recorte.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { and, eq, inArray } from 'drizzle-orm'

import { createContractorAssistantCityCache } from '../../src/contractor-portal/application/assistant/contractor-assistant-city-cache.service.js'
import { createContractorAssistantResponder } from '../../src/contractor-portal/application/assistant/contractor-assistant-responder.service.js'
import { createAskContractorAssistant } from '../../src/contractor-portal/application/assistant/contractor-assistant.service.js'
import type { AssistantQuery } from '../../src/contractor-portal/domain/assistant/assistant.types.js'
import { nfeDocuments } from '../../src/database/nfe.schema.js'
import {
  companyOccurrenceTypes,
  tripDocumentOccurrences,
  tripDocuments,
  tripOccurrenceCases,
} from '../../src/database/trip.schema.js'
import { DrizzleContractorAssistantRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-assistant.repository.js'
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
const AURORA = { recipientName: 'Mercado Aurora', recipientTax: '11111111000191' }
const RIO_PRETO = { recipientName: 'Loja Rio Preto', recipientTax: '22222222000192' }

/** Índice 0: a nota antiga, emitida em 2024 e entregue — atrás das 101 mais novas. */
const OLD_NOTE: WorldNote = {
  ...AURORA,
  city: 'Ribeirão Preto',
  deliveredAt: '2024-06-03T10:00:00Z',
  issuedAt: '2024-06-01T10:00:00Z',
}
/** Índices 1..101: a caminho para Campinas; as 3 primeiras chegam hoje, as 2 seguintes estão atrasadas. */
const RECENT_NOTES: readonly WorldNote[] = Array.from({ length: 101 }, (_, offset) => ({
  ...AURORA,
  city: 'Campinas',
  issuedAt: new Date(Date.UTC(2026, 10, 1, 8, offset)).toISOString(),
  ...(offset < 3 ? { estimatedArrivalAt: '2026-12-02T20:00:00Z' } : {}),
  ...(offset >= 3 && offset < 5 ? { estimatedArrivalAt: '2026-11-30T20:00:00Z' } : {}),
}))
/** Índices 102..107: seis notas de mesmo número, séries diferentes (o teto da busca é 5). */
const SAME_NUMBER: readonly WorldNote[] = Array.from({ length: 6 }, (_, offset) => ({
  ...AURORA,
  city: 'Campinas',
  deliveredAt: '2026-11-20T10:00:00Z',
  issuedAt: new Date(Date.UTC(2026, 10, 10, 8, offset)).toISOString(),
  number: '555',
  series: String(offset + 1),
}))
/** Índices 108..109 (e 112): a mesma cidade com e sem acento; 30 h da emissão à entrega cada. */
const ACCENTED: WorldNote = {
  ...RIO_PRETO,
  city: 'São José do Rio Preto',
  deliveredAt: '2026-11-21T16:00:00Z',
  issuedAt: '2026-11-20T10:00:00Z',
}
const ACCENTED_CITY: readonly WorldNote[] = [
  ACCENTED,
  {
    ...RIO_PRETO,
    city: 'SAO JOSE DO RIO PRETO',
    deliveredAt: '2026-11-23T16:00:00Z',
    issuedAt: '2026-11-22T10:00:00Z',
  },
]
/** Índice 110: a nota do vizinho (outro contratante da empresa), número `970110`, cidade que o recorte não tem. */
const NEIGHBOR_NOTE: WorldNote = {
  city: 'Manaus',
  emitterTax: NEIGHBOR_TAX_ID,
  issuedAt: '2026-11-15T10:00:00Z',
  recipientName: 'Vizinho',
  recipientTax: '99999999000199',
  state: 'AM',
}
/** Índice 112: a grafia com acento é a mais frequente (é a que o assistente mostra). */
const ACCENTED_AGAIN: WorldNote = {
  ...ACCENTED,
  deliveredAt: '2026-11-21T17:00:00Z',
  issuedAt: '2026-11-20T11:00:00Z',
}
/** Índice 113: número gravado com zeros à esquerda; a pergunta vem sem eles. */
const PADDED_NUMBER: WorldNote = {
  ...AURORA,
  city: 'Campinas',
  deliveredAt: '2026-10-05T10:00:00Z',
  issuedAt: '2026-10-01T10:00:00Z',
  number: '000777',
}
/** Índice 111: devolvida em novembro. */
const RETURNED_NOTE: WorldNote = {
  ...AURORA,
  city: 'Campinas',
  deliveredAt: '2026-11-25T10:00:00Z',
  issuedAt: '2026-11-24T10:00:00Z',
  returned: true,
}

const NOTES: readonly WorldNote[] = [
  OLD_NOTE,
  ...RECENT_NOTES,
  ...SAME_NUMBER,
  ...ACCENTED_CITY,
  NEIGHBOR_NOTE,
  RETURNED_NOTE,
  ACCENTED_AGAIN,
  PADDED_NUMBER,
]
const NEIGHBOR_NUMBER = '970110'
const NOVEMBER = {
  from: new Date('2026-11-01T03:00:00.000Z'),
  kind: 'month',
  until: new Date('2026-12-01T03:00:00.000Z'),
} as const

let shared: SharedWorldDatabase | undefined
let world: PortalWorld
let repository: DrizzleContractorAssistantRepository

/** Uma ocorrência aguardando o contratante em cada nota (a da nota antiga e a de uma vizinha de lista). */
async function seedOccurrences(
  database: SharedWorldDatabase,
  numbers: readonly string[],
): Promise<void> {
  const { db } = database.database
  const occurrenceTypeId = crypto.randomUUID()
  await db.insert(companyOccurrenceTypes).values({
    active: true,
    companyId: world.companyId,
    id: occurrenceTypeId,
    name: 'Avaria',
    notifies: false,
    redeliveryPolicy: 'allowed',
    stage: 'separation',
  })
  const links = await db
    .select({ id: tripDocuments.id })
    .from(tripDocuments)
    .innerJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, tripDocuments.companyId),
        eq(nfeDocuments.id, tripDocuments.nfeDocumentId),
      ),
    )
    .where(
      and(eq(nfeDocuments.companyId, world.companyId), inArray(nfeDocuments.number, [...numbers])),
    )
  for (const link of links) {
    const occurrenceId = crypto.randomUUID()
    await db.insert(tripDocumentOccurrences).values({
      actorUserId: world.context.userId,
      companyId: world.companyId,
      createdAt: new Date('2026-11-28T10:00:00Z'),
      id: occurrenceId,
      occurrenceTypeId,
      stage: 'separation',
      tripDocumentId: link.id,
    })
    await db.insert(tripOccurrenceCases).values({
      companyId: world.companyId,
      occurrenceId,
      openedAt: new Date('2026-11-28T10:00:00Z'),
      redeliveryPolicy: 'allowed',
      status: 'awaiting_contractor',
    })
  }
}

function ask(query: AssistantQuery) {
  const responder = createContractorAssistantResponder({ data: repository })
  return responder.answer({ context: world.context, now: NOW, query, scope: world.scope })
}

describe('assistente do portal contra Postgres (spec 354 T4.2)', () => {
  beforeAll(async () => {
    if (databaseUrl === undefined) return
    shared = await openSharedWorldDatabase(databaseUrl, 'transportada_portal_assistant')
    world = await seedPortalWorld(shared.database, NOTES)
    repository = new DrizzleContractorAssistantRepository(shared.database.db)
    await seedOccurrences(shared, ['970000', '970001'])
  })

  afterAll(async () => {
    await shared?.close()
  })

  testWithPostgres(
    'nota antiga é achada: a busca olha o recorte inteiro, não as 100 da lista',
    async () => {
      const latest = await world.repository.listDeliveries({
        context: world.context,
        limit: 100,
        scope: world.scope,
      })
      expect(latest.map((delivery) => delivery.number)).not.toContain('970000')

      const answer = await ask({
        intent: 'note_status',
        note: { kind: 'number', number: '970000', series: null },
      })
      expect(answer.cards).toEqual([
        {
          accessKey: `350000${'8'.repeat(38)}`,
          action: 'open-delivery',
          deliveredAt: '2024-06-03T10:00:00.000Z',
          estimatedArrivalAt: null,
          number: '970000',
          series: '1',
          stage: 'delivered',
          type: 'delivery',
        },
      ])
    },
  )

  testWithPostgres(
    'número com zeros à esquerda e série; série errada não acha; chave acha',
    async () => {
      const found = await repository.findDeliveriesByNumber({
        context: world.context,
        note: { kind: 'number', number: '970000', series: '001' },
        scope: world.scope,
      })
      expect(found.map((delivery) => delivery.number)).toEqual(['970000'])
      const wrongSeries = await repository.findDeliveriesByNumber({
        context: world.context,
        note: { kind: 'number', number: '970000', series: '2' },
        scope: world.scope,
      })
      expect(wrongSeries).toEqual([])
      const byKey = await repository.findDeliveriesByNumber({
        context: world.context,
        note: { accessKey: `350000${'8'.repeat(38)}`, kind: 'access_key' },
        scope: world.scope,
      })
      expect(byKey.map((delivery) => delivery.number)).toEqual(['970000'])
      const padded = await repository.findDeliveriesByNumber({
        context: world.context,
        note: { kind: 'number', number: '777', series: null },
        scope: world.scope,
      })
      expect(padded.map((delivery) => delivery.number)).toEqual(['000777'])
    },
  )

  testWithPostgres('mesmo número em seis séries: só 5, da emissão mais recente', async () => {
    const found = await repository.findDeliveriesByNumber({
      context: world.context,
      note: { kind: 'number', number: '555', series: null },
      scope: world.scope,
    })
    expect(found.map((delivery) => delivery.series)).toEqual(['6', '5', '4', '3', '2'])
  })

  testWithPostgres(
    'nota de outro contratante responde igual a nota inexistente, nos três intents de nota',
    async () => {
      for (const intent of ['note_status', 'note_proof', 'open_occurrences'] as const) {
        const query = (number: string): AssistantQuery =>
          intent === 'open_occurrences'
            ? { intent, note: { kind: 'number', number, series: null }, period: null }
            : { intent, note: { kind: 'number', number, series: null } }
        const neighbor = await ask(query(NEIGHBOR_NUMBER))
        const missing = await ask(query('123456789'))
        expect(neighbor).toEqual(missing)
        expect(neighbor.cards).toEqual([{ type: 'note_not_found' }])
      }
      const neighborKey = await repository.findDeliveriesByNumber({
        context: world.context,
        note: { accessKey: `350110${'8'.repeat(38)}`, kind: 'access_key' },
        scope: world.scope,
      })
      expect(neighborKey).toEqual([])
    },
  )

  testWithPostgres(
    'canhoto e ocorrências da nota achada, pela mesma busca; a consulta só lê as notas pedidas',
    async () => {
      const note = { kind: 'number', number: '970000', series: null } as const
      const proofs = await ask({ intent: 'note_proof', note })
      expect(proofs.cards).toEqual([
        expect.objectContaining({ hasThumbnail: false, proofs: 0, type: 'note_proofs' }),
      ])
      const occurrences = await ask({ intent: 'open_occurrences', note, period: null })
      expect(occurrences.cards).toEqual([
        expect.objectContaining({
          number: '970000',
          occurrences: [
            { decided: false, openedAt: '2026-11-28T10:00:00.000Z', typeName: 'Avaria' },
          ],
          type: 'note_occurrences',
        }),
      ])
      const [old] = await repository.findDeliveriesByNumber({
        context: world.context,
        note,
        scope: world.scope,
      })
      const read = await repository.listNoteOccurrences({
        context: world.context,
        documentIds: old === undefined ? [] : [old.documentId],
        scope: world.scope,
      })
      expect(read.map((occurrence) => occurrence.nfeNumber)).toEqual(['970000'])
      const open = await ask({ intent: 'open_occurrences', note: null, period: NOVEMBER })
      expect(open.cards).toEqual([
        expect.objectContaining({
          byType: [expect.objectContaining({ total: 2, typeName: 'Avaria' })],
          open: 2,
        }),
      ])
    },
  )

  testWithPostgres(
    'cidades: só as do recorte, uma por grafia normalizada, já com tokens',
    async () => {
      const cities = createContractorAssistantCityCache({
        source: (params) => repository.listScopeCities(params),
      })
      const listed = await cities.listScopeCities({ context: world.context, scope: world.scope })
      expect(listed.map((city) => `${city.name}/${city.state}`).toSorted()).toEqual([
        'Campinas/SP',
        'Ribeirão Preto/SP',
        'São José do Rio Preto/SP',
      ])
      expect(listed.find((city) => city.name === 'Campinas')?.tokens).toEqual(['campinas'])
    },
  )

  testWithPostgres(
    'a caminho para Campinas: 10 cartões e "ver todas"; hoje: só as 3 de previsão hoje',
    async () => {
      const campinas = { name: 'Campinas', state: 'SP' }
      const forecast = await ask({ city: campinas, intent: 'city_forecast' })
      expect(forecast.cards.filter((card) => card.type === 'delivery')).toHaveLength(10)
      expect(forecast.cards.at(-1)).toEqual({
        search: 'Campinas',
        status: 'transit',
        type: 'see_all',
      })

      const today = await ask({
        city: null,
        intent: 'in_transit_today',
        period: {
          from: new Date('2026-12-02T03:00:00.000Z'),
          kind: 'today',
          until: new Date('2026-12-03T03:00:00.000Z'),
        },
      })
      expect(today.cards.map((card) => card.type)).toEqual(['delivery', 'delivery', 'delivery'])

      const otherCity = await ask({
        city: { name: 'Ribeirão Preto', state: 'SP' },
        intent: 'city_forecast',
      })
      expect(otherCity.cards).toEqual([])
    },
  )

  testWithPostgres('atrasadas: as 2 de previsão vencida, sem "ver todas"', async () => {
    const late = await ask({ city: null, intent: 'late' })
    expect(late.cards).toHaveLength(2)
    expect(late.cards.every((card) => card.type === 'delivery' && card.stage === 'transit')).toBe(
      true,
    )
  })

  testWithPostgres('tempo por cidade junta as grafias; período e devoluções do mês', async () => {
    const time = await ask({
      city: { name: 'São José do Rio Preto', state: 'SP' },
      intent: 'city_delivery_time',
      period: NOVEMBER,
    })
    expect(time.cards).toEqual([
      expect.objectContaining({ delivered: 3, issuedToDeliveredHours: 30 }),
    ])
    const returns = await ask({ intent: 'returns', period: NOVEMBER })
    expect(returns.cards).toEqual([
      expect.objectContaining({ reasons: [{ count: 1, reason: 'recipient_absent' }], returned: 1 }),
    ])
    const summary = await ask({ intent: 'period_summary', period: NOVEMBER })
    expect(summary.cards[0]).toMatchObject({ delivered: 9, returned: 1, type: 'period_summary' })
  })

  testWithPostgres(
    'de ponta a ponta: o texto acha a nota antiga e a cidade com outra grafia',
    async () => {
      const askAssistant = createAskContractorAssistant({
        cities: createContractorAssistantCityCache({
          source: (params) => repository.listScopeCities(params),
        }),
        clock: () => NOW,
        responder: createContractorAssistantResponder({ data: repository }),
      })
      const note = await askAssistant({
        context: world.context,
        scope: world.scope,
        text: 'cadê a nota 970000?',
      })
      expect(note).toMatchObject({ answer: { intent: 'note_status' }, outcome: 'answered' })
      const city = await askAssistant({
        context: world.context,
        scope: world.scope,
        text: 'quanto demora para sao jose do rio preto',
      })
      expect(city).toMatchObject({
        answer: { cards: [{ city: 'São José do Rio Preto', type: 'city_delivery_time' }] },
        outcome: 'answered',
      })
      const neighborCity = await askAssistant({
        context: world.context,
        scope: world.scope,
        text: 'previsão para Manaus',
      })
      expect(neighborCity).toMatchObject({
        draft: { reason: 'missing_city' },
        outcome: 'unanswered',
      })
    },
  )
})
