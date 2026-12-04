/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.2: os respondedores dos 10 intents e o cache de cidades, com a porta de dados falsa. O que se cobra:
 * cada intent chama a consulta certa com o recorte **inteiro** (mesma referência), os cartões levam só dados, nota que
 * a busca não acha responde `note_not_found` em todo intent de nota, e o cache é por usuário **e** recorte.
 */
import { describe, expect, test } from 'bun:test'

import { createContractorAssistantCityCache } from '../../src/contractor-portal/application/assistant/contractor-assistant-city-cache.service.js'
import { createContractorAssistantResponder } from '../../src/contractor-portal/application/assistant/contractor-assistant-responder.service.js'
import type { ContractorAssistantDataPort } from '../../src/contractor-portal/application/assistant/contractor-assistant.types.js'
import type { ContractorDelivery } from '../../src/contractor-portal/application/contractor-portal.types.js'
import {
  ASSISTANT_LIST_LIMIT,
  ASSISTANT_SUGGESTION_IDS,
} from '../../src/contractor-portal/domain/assistant/assistant.constant.js'
import type {
  AssistantCity,
  AssistantQuery,
} from '../../src/contractor-portal/domain/assistant/assistant.types.js'
import type { ContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'

const NOW = new Date('2026-12-03T15:00:00.000Z')
const DAY_MS = 24 * 60 * 60 * 1000
const CONTEXT = { companyId: 'company-a', userId: 'user-a' } as unknown as CompanyContext
const SCOPE: ContractorScope = { contractorIds: ['contractor-a'], taxIds: ['30290856000160'] }
const CAMPINAS: AssistantCity = { name: 'Campinas', state: 'SP' }
const NOTE = { kind: 'number', number: '48213', series: null } as const
const TODAY = {
  from: new Date('2026-12-03T03:00:00.000Z'),
  kind: 'today',
  until: new Date('2026-12-04T03:00:00.000Z'),
} as const

function delivery(overrides: Partial<ContractorDelivery> = {}): ContractorDelivery {
  return {
    accessKey: '3'.repeat(44),
    arrivalToDeliveryMinutes: null,
    arrivedAt: null,
    separatedAt: null,
    deliveredAt: null,
    destinationCity: 'Campinas',
    destinationPoint: null,
    destinationState: 'SP',
    documentId: 'document-1',
    estimatedArrivalAt: '2026-12-03T18:00:00.000Z',
    issuedAt: '2026-12-01T10:00:00.000Z',
    lastEvent: null,
    loadedAt: null,
    number: '48213',
    recipientName: 'Mercado Aurora',
    returnReason: null,
    separationStatus: 'loaded',
    series: '1',
    tripStatus: 'in_transit',
    vehicleCategory: 'truck',
    totalValue: '100.00',
    ...overrides,
  }
}

type Call = { readonly method: string; readonly params: Record<string, unknown> }

function fakeData(overrides: Partial<ContractorAssistantDataPort> = {}) {
  const calls: Call[] = []
  const record =
    <T>(method: string, value: T) =>
    async (params: object): Promise<T> => {
      calls.push({ method, params: params as Record<string, unknown> })
      return value
    }
  const base: ContractorAssistantDataPort = {
    findDeliveriesByNumber: record('findDeliveriesByNumber', [delivery()]),
    listDeliveries: record('listDeliveries', { deliveries: [delivery()], hasMore: false }),
    listNoteOccurrences: record('listNoteOccurrences', []),
    listNoteProofs: record('listNoteProofs', []),
    summarizeCityDeliveryTime: record('summarizeCityDeliveryTime', null),
    summarizeOpenOccurrences: record('summarizeOpenOccurrences', { byType: [], open: 0 }),
    summarizePeriod: record('summarizePeriod', {
      delivered: 7,
      inTransit: 2,
      late: 1,
      returned: 1,
      times: {
        daily: [],
        forecast: { completesBy: null, open: 0, overdue: 0, remainingHours: null, withForecast: 0 },
        onTime: 5,
        stages: {
          issuedToDelivered: { hours: null, samples: 0 },
          issuedToSeparated: { hours: null, samples: 0 },
          arrivedToDelivered: { hours: null, samples: 0 },
          loadedToArrived: { hours: null, samples: 0 },
          loadedToDelivered: { hours: null, samples: 0 },
          separatedToLoaded: { hours: null, samples: 0 },
        },
        value: { delivered: '700.00', inTransit: '200.00', total: '1000.00' },
        withEstimate: 6,
      },
      total: 10,
      waiting: 0,
    }),
    summarizeReturns: record('summarizeReturns', { others: null, rows: [] }),
  }
  const wrapped = Object.fromEntries(
    Object.entries(overrides).map(([method, implementation]) => [
      method,
      async (params: object) => {
        calls.push({ method, params: params as Record<string, unknown> })
        return (implementation as (params: object) => Promise<unknown>)(params)
      },
    ]),
  )
  return { calls, data: { ...base, ...wrapped } as ContractorAssistantDataPort }
}

async function answer(query: AssistantQuery, overrides: Partial<ContractorAssistantDataPort> = {}) {
  const { calls, data } = fakeData(overrides)
  const responder = createContractorAssistantResponder({ data })
  const result = await responder.answer({ context: CONTEXT, now: NOW, query, scope: SCOPE })
  return { calls, result }
}

describe('assistente do portal — respondedores (spec 354 T4.2)', () => {
  test('note_status: um cartão por nota achada, com etapa e ação pela chave; busca com o recorte inteiro', async () => {
    const { calls, result } = await answer({ intent: 'note_status', note: NOTE })
    expect(result.intent).toBe('note_status')
    expect(result.cards).toEqual([
      {
        accessKey: '3'.repeat(44),
        action: 'open-delivery',
        deliveredAt: null,
        estimatedArrivalAt: '2026-12-03T18:00:00.000Z',
        number: '48213',
        series: '1',
        stage: 'transit',
        type: 'delivery',
      },
    ])
    expect(calls).toHaveLength(1)
    expect(calls[0]?.method).toBe('findDeliveriesByNumber')
    expect(calls[0]?.params['scope']).toBe(SCOPE)
    expect(calls[0]?.params['context']).toBe(CONTEXT)
    expect(calls[0]?.params['note']).toEqual(NOTE)
  })

  test('nota que a busca não acha: `note_not_found` nos três intents de nota, sem outra consulta', async () => {
    const notFound = { findDeliveriesByNumber: async () => [] }
    for (const query of [
      { intent: 'note_status', note: NOTE },
      { intent: 'note_proof', note: NOTE },
      { intent: 'open_occurrences', note: NOTE, period: null },
    ] as const) {
      const { calls, result } = await answer(query, notFound)
      expect(result.cards).toEqual([{ type: 'note_not_found' }])
      expect(calls.map((call) => call.method)).toEqual(['findDeliveriesByNumber'])
    }
  })

  test('note_proof: conta os comprovantes da nota achada e diz se há miniatura; ids só da busca recortada', async () => {
    const original = { bucket: 'b', mimeType: 'image/jpeg', objectKey: 'k' }
    const { calls, result } = await answer(
      { intent: 'note_proof', note: NOTE },
      {
        listNoteProofs: async () => [
          {
            createdAt: NOW,
            kind: 'signature',
            nfeDocumentId: 'document-1',
            original,
            thumbnail: null,
          },
          {
            createdAt: NOW,
            kind: 'photo',
            nfeDocumentId: 'document-1',
            original,
            thumbnail: original,
          },
        ],
      },
    )
    expect(result.cards).toEqual([
      {
        accessKey: '3'.repeat(44),
        action: 'open-delivery',
        hasThumbnail: true,
        number: '48213',
        proofs: 2,
        series: '1',
        type: 'note_proofs',
      },
    ])
    expect(calls[1]?.params['documentIds']).toEqual(['document-1'])
    expect(JSON.stringify(result)).not.toContain('objectKey')
  })

  test('note_proof sem comprovante: o cartão diz zero, sem miniatura', async () => {
    const { result } = await answer({ intent: 'note_proof', note: NOTE })
    expect(result.cards).toEqual([
      expect.objectContaining({ hasThumbnail: false, proofs: 0, type: 'note_proofs' }),
    ])
  })

  test('open_occurrences com nota: as ocorrências da nota, decididas ou não', async () => {
    const occurrence = {
      caseStatus: 'awaiting_contractor',
      decidedAt: null,
      decisionKind: null,
      deliveredToDriverAt: null,
      firstResponseAt: null,
      items: [],
      nfeAccessKey: '3'.repeat(44),
      nfeNumber: '48213',
      nfeSeries: '1',
      note: 'texto do motorista',
      occurrenceId: 'occurrence-1',
      occurrenceTypeName: 'Avaria',
      openedAt: '2026-12-02T10:00:00.000Z',
      resolvedAt: null,
      stage: 'delivery',
    } as const
    const { calls, result } = await answer(
      { intent: 'open_occurrences', note: NOTE, period: null },
      {
        listNoteOccurrences: async () => [
          occurrence,
          { ...occurrence, decidedAt: '2026-12-02T12:00:00.000Z', occurrenceTypeName: 'Falta' },
        ],
      },
    )
    expect(result.cards).toEqual([
      {
        accessKey: '3'.repeat(44),
        action: 'open-delivery',
        number: '48213',
        occurrences: [
          { decided: false, openedAt: '2026-12-02T10:00:00.000Z', typeName: 'Avaria' },
          { decided: true, openedAt: '2026-12-02T10:00:00.000Z', typeName: 'Falta' },
        ],
        series: '1',
        type: 'note_occurrences',
      },
    ])
    expect(calls[1]?.params['documentIds']).toEqual(['document-1'])
    expect(calls[1]?.params['scope']).toBe(SCOPE)
    expect(JSON.stringify(result)).not.toContain('texto do motorista')
  })

  test('mesmo número em duas séries: cada cartão só com as ocorrências e comprovantes da própria nota', async () => {
    const second = delivery({ accessKey: '4'.repeat(44), documentId: 'document-2', series: '2' })
    const original = { bucket: 'b', mimeType: 'image/jpeg', objectKey: 'k' }
    const twoNotes = { findDeliveriesByNumber: async () => [delivery(), second] }
    const occurrences = await answer(
      { intent: 'open_occurrences', note: NOTE, period: null },
      {
        ...twoNotes,
        listNoteOccurrences: async () => [
          {
            caseStatus: 'awaiting_contractor',
            decidedAt: null,
            decisionKind: null,
            deliveredToDriverAt: null,
            firstResponseAt: null,
            items: [],
            nfeAccessKey: '4'.repeat(44),
            nfeNumber: '48213',
            nfeSeries: '2',
            note: '',
            occurrenceId: 'occurrence-2',
            occurrenceTypeName: 'Avaria',
            openedAt: '2026-12-02T10:00:00.000Z',
            resolvedAt: null,
            stage: 'delivery',
          },
        ],
      },
    )
    expect(
      occurrences.result.cards.map((card) =>
        card.type === 'note_occurrences' ? card.occurrences.length : -1,
      ),
    ).toEqual([0, 1])
    const proofs = await answer(
      { intent: 'note_proof', note: NOTE },
      {
        ...twoNotes,
        listNoteProofs: async () => [
          { createdAt: NOW, kind: 'photo', nfeDocumentId: 'document-2', original, thumbnail: null },
        ],
      },
    )
    expect(
      proofs.result.cards.map((card) => (card.type === 'note_proofs' ? card.proofs : -1)),
    ).toEqual([0, 1])
  })

  test('open_occurrences sem nota: total aberto e por tipo; sem período, os últimos 30 dias', async () => {
    const byType = [
      {
        averageResolutionHours: null,
        resolved: 1,
        total: 3,
        totalValue: '1500.00',
        typeName: 'Avaria',
      },
    ]
    const { calls, result } = await answer(
      { intent: 'open_occurrences', note: null, period: null },
      { summarizeOpenOccurrences: async () => ({ byType, open: 2 }) },
    )
    expect(result.cards).toEqual([
      {
        byType,
        open: 2,
        period: {
          from: new Date(NOW.getTime() - 30 * DAY_MS).toISOString(),
          until: NOW.toISOString(),
        },
        type: 'open_occurrences',
      },
    ])
    expect(calls[0]?.params['scope']).toBe(SCOPE)
  })

  test('late: atrasadas até 10, com a cidade quando dita; passou do teto, "ver todas" com o filtro', async () => {
    const { calls, result } = await answer(
      { city: CAMPINAS, intent: 'late' },
      { listDeliveries: async () => ({ deliveries: [delivery()], hasMore: true }) },
    )
    expect(calls[0]?.params).toMatchObject({
      city: CAMPINAS,
      estimatedArrival: null,
      limit: ASSISTANT_LIST_LIMIT,
      now: NOW,
      status: 'late',
    })
    expect(calls[0]?.params['scope']).toBe(SCOPE)
    expect(result.cards.at(-1)).toEqual({ search: 'Campinas', status: 'late', type: 'see_all' })
    expect(result.cards[0]).toMatchObject({ type: 'delivery' })
  })

  test('late sem mais notas e sem cidade: sem "ver todas"', async () => {
    const { calls, result } = await answer({ city: null, intent: 'late' })
    expect(calls[0]?.params['city']).toBeNull()
    expect(result.cards.map((card) => card.type)).toEqual(['delivery'])
  })

  test('in_transit_today: a caminho com previsão no dia pedido', async () => {
    const { calls } = await answer({ city: null, intent: 'in_transit_today', period: TODAY })
    expect(calls[0]?.params).toMatchObject({
      estimatedArrival: { from: TODAY.from, until: TODAY.until },
      status: 'transit',
    })
  })

  test('city_forecast: a caminho para a cidade, sem corte de previsão', async () => {
    const { calls, result } = await answer(
      { city: CAMPINAS, intent: 'city_forecast' },
      { listDeliveries: async () => ({ deliveries: [], hasMore: true }) },
    )
    expect(calls[0]?.params).toMatchObject({
      city: CAMPINAS,
      estimatedArrival: null,
      status: 'transit',
    })
    expect(result.cards).toEqual([{ search: 'Campinas', status: 'transit', type: 'see_all' }])
  })

  test('period_summary: contagens, valor e no prazo do período pedido', async () => {
    const period = {
      from: new Date('2026-11-01T03:00:00.000Z'),
      kind: 'month',
      until: new Date('2026-12-01T03:00:00.000Z'),
    } as const
    const { calls, result } = await answer({ intent: 'period_summary', period })
    expect(calls[0]?.params['period']).toEqual({ from: period.from, until: period.until })
    expect(result.cards).toEqual([
      {
        delivered: 7,
        inTransit: 2,
        late: 1,
        onTime: 5,
        period: { from: period.from.toISOString(), until: period.until.toISOString() },
        returned: 1,
        total: 10,
        type: 'period_summary',
        value: { delivered: '700.00', inTransit: '200.00', total: '1000.00' },
        waiting: 0,
        withEstimate: 6,
      },
    ])
  })

  test('returns: total de devolvidas conta o "Outros"; motivos só as linhas', async () => {
    const { result } = await answer(
      { intent: 'returns', period: null },
      {
        summarizeReturns: async () => ({
          others: { count: 4, reason: null, value: '40.00' },
          rows: [
            { count: 3, reason: 'Endereço não localizado', value: '30.00' },
            { count: 1, reason: null, value: '10.00' },
          ],
        }),
      },
    )
    expect(result.cards).toEqual([
      {
        period: {
          from: new Date(NOW.getTime() - 30 * DAY_MS).toISOString(),
          until: NOW.toISOString(),
        },
        reasons: [
          { count: 3, reason: 'Endereço não localizado' },
          { count: 1, reason: null },
        ],
        returned: 8,
        type: 'returns',
      },
    ])
  })

  test('city_delivery_time: horas da cidade; sem entrega no período, zero e horas nulas', async () => {
    const row = {
      delivered: 4,
      arrivedToDeliveredHours: 2,
      arrivedToDeliveredSamples: 2,
      issuedToDeliveredHours: 30.5,
      issuedToDeliveredSamples: 4,
      label: 'Campinas/SP',
      loadedToArrivedHours: 4,
      loadedToArrivedSamples: 2,
      loadedToDeliveredHours: 12,
      loadedToDeliveredSamples: 3,
    }
    const found = await answer(
      { city: CAMPINAS, intent: 'city_delivery_time', period: null },
      { summarizeCityDeliveryTime: async () => row },
    )
    expect(found.calls[0]?.params['city']).toBe(CAMPINAS)
    expect(found.result.cards).toEqual([
      expect.objectContaining({
        city: 'Campinas',
        delivered: 4,
        issuedToDeliveredHours: 30.5,
        loadedToDeliveredHours: 12,
        state: 'SP',
        type: 'city_delivery_time',
      }),
    ])
    const empty = await answer({ city: CAMPINAS, intent: 'city_delivery_time', period: null })
    expect(empty.result.cards).toEqual([
      expect.objectContaining({
        delivered: 0,
        issuedToDeliveredHours: null,
        loadedToDeliveredHours: null,
      }),
    ])
  })

  test('help: sem consulta e sem cartão; as sugestões nunca repetem o intent respondido', async () => {
    const help = await answer({ intent: 'help' })
    expect(help.calls).toHaveLength(0)
    expect(help.result.cards).toEqual([])
    const late = await answer({ city: null, intent: 'late' })
    expect(late.result.suggestions).not.toContain('late')
    expect(late.result.suggestions).toEqual(
      ASSISTANT_SUGGESTION_IDS.filter((suggestion) => suggestion !== 'late'),
    )
  })
})

describe('assistente do portal — cache de cidades (spec 354 T4.2)', () => {
  function cache(rows: readonly AssistantCity[]) {
    const seen: { readonly scope: ContractorScope; readonly userId: string }[] = []
    let now = NOW.getTime()
    const port = createContractorAssistantCityCache({
      clock: () => new Date(now),
      source: async ({ context, scope }) => {
        seen.push({ scope, userId: context.userId })
        return rows
      },
    })
    return {
      advance: (ms: number) => {
        now += ms
      },
      port,
      seen,
    }
  }

  test('mesma conta e mesmo recorte em 5 min: uma leitura só; cidades já normalizadas e sem grafia repetida', async () => {
    const { port, seen } = cache([
      { name: 'São Paulo', state: 'SP' },
      { name: 'Sao  Paulo', state: 'sp' },
      { name: 'São Paulo', state: 'RS' },
      { name: '  ', state: 'SP' },
    ])
    const first = await port.listScopeCities({ context: CONTEXT, scope: SCOPE })
    const second = await port.listScopeCities({ context: CONTEXT, scope: SCOPE })
    expect(seen).toHaveLength(1)
    expect(second).toBe(first)
    expect(first).toEqual([
      { name: 'São Paulo', state: 'SP', tokens: ['sao', 'paulo'] },
      { name: 'São Paulo', state: 'RS', tokens: ['sao', 'paulo'] },
    ])
  })

  test('outra conta, outro recorte ou depois de 5 min: lê de novo', async () => {
    const { advance, port, seen } = cache([CAMPINAS])
    await port.listScopeCities({ context: CONTEXT, scope: SCOPE })
    const otherUser = { ...CONTEXT, userId: 'user-b' } as CompanyContext
    await port.listScopeCities({ context: otherUser, scope: SCOPE })
    const otherScope = { contractorIds: ['contractor-b'], taxIds: ['12345678000190'] }
    await port.listScopeCities({ context: CONTEXT, scope: otherScope })
    expect(seen).toHaveLength(3)
    advance(5 * 60 * 1000 - 1)
    await port.listScopeCities({ context: CONTEXT, scope: SCOPE })
    expect(seen).toHaveLength(3)
    advance(1)
    await port.listScopeCities({ context: CONTEXT, scope: SCOPE })
    expect(seen).toHaveLength(4)
    expect(seen[3]?.scope).toBe(SCOPE)
  })
})
