/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import locale from '../../src/modules/assistant/assistant.locale.json'
import {
  cardActionLabel,
  cardLines,
  cardTarget,
  countUnreadAnswers,
  isUnreadAnswer,
} from '../../src/modules/assistant/assistant.service'
import { ASSISTANT_SUGGESTION_IDS } from '../../src/modules/assistant/assistant.types'
import type { MyAssistantQuestion } from '../../src/modules/assistant/assistant.types'
import {
  toAssistantCard,
  toAssistantReply,
  toMyAssistantQuestions,
} from '../../src/modules/assistant/assistant.validation'
import { createPortalClient } from '../../src/modules/shared/portalClient.service'

function readSource(relativePath: string): string {
  return readFileSync(new URL(`../../src/${relativePath}`, import.meta.url), 'utf8')
}

const NOTE = { accessKey: '3'.repeat(44), number: '1234', series: '1' }
const PERIOD = { from: '2026-12-01T03:00:00.000Z', until: '2026-12-08T03:00:00.000Z' }

function question(overrides: Partial<MyAssistantQuestion>): MyAssistantQuestion {
  return {
    answer: 'Boleto enviado por e-mail.',
    answerReadAt: null,
    answeredAt: '2026-12-03T12:00:00.000Z',
    askedAt: '2026-12-03T10:00:00.000Z',
    id: 'q-1',
    status: 'answered',
    text: 'Cadê o boleto?',
    ...overrides,
  }
}

describe('respostas do assistente', () => {
  test('resposta com cartões valida cada cartão e mantém só sugestões conhecidas', () => {
    const reply = toAssistantReply({
      data: {
        cards: [
          {
            ...NOTE,
            deliveredAt: null,
            estimatedArrivalAt: null,
            stage: 'transit',
            type: 'delivery',
          },
          { type: 'note_not_found' },
        ],
        intent: 'note_status',
        outcome: 'answered',
        suggestions: ['late', 'inventada', 'help'],
      },
    })

    expect(reply?.outcome).toBe('answered')
    expect(reply?.outcome === 'answered' ? reply.cards.map((card) => card.type) : []).toEqual([
      'delivery',
      'note_not_found',
    ])
    expect(reply?.suggestions).toEqual(['late', 'help'])
  })

  test('cartão de tipo desconhecido ou sem chave de acesso some em vez de quebrar a tela', () => {
    expect(toAssistantCard({ type: 'cartao_novo' })).toBeNull()
    expect(toAssistantCard({ number: '1', series: '1', type: 'note_proofs' })).toBeNull()
    expect(toAssistantCard({ status: 'delivered', type: 'see_all' })).toBeNull()
  })

  test('sem resposta devolve o id da pergunta; corpo estranho vira nulo', () => {
    expect(
      toAssistantReply({ data: { outcome: 'unanswered', questionId: 'q-9', suggestions: [] } }),
    ).toEqual({ outcome: 'unanswered', questionId: 'q-9', suggestions: [] })
    expect(toAssistantReply({ data: { outcome: 'unanswered' } })).toBeNull()
    expect(toAssistantReply({})).toBeNull()
  })

  test('cada cartão com nota leva à nota; o ver todas leva à lista filtrada', () => {
    const delivery = toAssistantCard({ ...NOTE, stage: 'transit', type: 'delivery' })
    const seeAll = toAssistantCard({ search: 'Franca', status: 'transit', type: 'see_all' })

    expect(delivery === null ? null : cardTarget(delivery)).toEqual({
      accessKey: NOTE.accessKey,
      tab: 'deliveries',
    })
    expect(delivery === null ? null : cardActionLabel(delivery)).toBe('Abrir nota')
    expect(seeAll === null ? null : cardTarget(seeAll)).toEqual({
      search: 'Franca',
      status: 'transit',
      tab: 'deliveries',
    })
    const notFound = toAssistantCard({ type: 'note_not_found' })
    expect(notFound === null ? undefined : cardTarget(notFound)).toBeNull()
  })

  test('o cartão de resumo escreve o período e o valor em reais', () => {
    const card = toAssistantCard({
      delivered: 8,
      inTransit: 2,
      late: 1,
      onTime: 6,
      period: PERIOD,
      returned: 0,
      total: 11,
      type: 'period_summary',
      value: { delivered: '800.00', inTransit: '200.00', total: '1000.00' },
      waiting: 0,
      withEstimate: 8,
    })
    const lines = card === null ? [] : cardLines(card)

    expect(lines[0]).toBe('De 01/12/2026 até 07/12/2026')
    expect(lines).toContain('11 nota(s) no período')
    expect(lines).toContain('6 de 8 no prazo')
    expect(lines.at(-1)).toContain('1.000,00')
  })

  test('o texto de toda sugestão e de toda etapa existe no locale', () => {
    for (const id of ASSISTANT_SUGGESTION_IDS) expect(locale.suggestions[id]).toBeTruthy()
    for (const stage of ['delivered', 'received', 'returned', 'separating', 'transit']) {
      expect(locale.stages[stage as keyof typeof locale.stages]).toBeTruthy()
    }
  })
})

describe('minhas perguntas', () => {
  test('só resposta escrita e ainda não lida conta como nova', () => {
    const rows = [
      question({ id: 'a' }),
      question({ answerReadAt: '2026-12-03T13:00:00.000Z', id: 'b' }),
      question({ answer: null, answeredAt: null, id: 'c', status: 'pending' }),
      question({ answer: null, id: 'd', status: 'closed' }),
    ]

    expect(rows.map(isUnreadAnswer)).toEqual([true, false, false, false])
    expect(countUnreadAnswers(rows)).toBe(1)
  })

  test('linha sem id, data ou texto é descartada e status estranho vira aguardando', () => {
    const rows = toMyAssistantQuestions({
      data: [
        { answer: null, askedAt: '2026-12-03T10:00:00Z', id: 'x', status: 'triagem', text: 'Oi' },
        { askedAt: '2026-12-03T10:00:00Z', text: 'sem id' },
      ],
    })

    expect(rows).toHaveLength(1)
    expect(rows[0]?.status).toBe('pending')
  })
})

describe('cliente do portal para o assistente', () => {
  function createClient(responses: readonly Response[]) {
    const calls: { body: string | undefined; method: string | undefined; url: string }[] = []
    const queue = [...responses]
    const client = createPortalClient({
      apiUrl: 'https://api.test',
      fetch: (input, init) => {
        calls.push({
          body: init?.body as string | undefined,
          method: init?.method,
          url: input instanceof Request ? input.url : input.toString(),
        })
        return Promise.resolve(queue.shift() ?? new Response(null, { status: 500 }))
      },
      getAccessToken: () => Promise.resolve('token'),
    })
    return { calls, client }
  }

  test('pergunta por texto e por sugestão nas rotas do próprio usuário', async () => {
    const answered = () =>
      new Response(
        JSON.stringify({
          data: { cards: [], intent: 'help', outcome: 'answered', suggestions: [] },
        }),
      )
    const { calls, client } = createClient([answered(), answered()])

    await client.askAssistant({ text: 'onde está a nota 1234?' })
    await client.askAssistant({ suggestionId: 'late' })

    expect(calls.map((call) => [call.method, call.url])).toEqual([
      ['POST', 'https://api.test/client/me/assistant/questions'],
      ['POST', 'https://api.test/client/me/assistant/questions'],
    ])
    expect(calls.map((call) => call.body)).toEqual([
      JSON.stringify({ text: 'onde está a nota 1234?' }),
      JSON.stringify({ suggestionId: 'late' }),
    ])
  })

  test('resposta ilegível vira RESPONSE_INVALID e marcar como lida usa o id codificado', async () => {
    const { calls, client } = createClient([
      new Response(JSON.stringify({ data: {} })),
      new Response(null, { status: 204 }),
    ])

    const failure = await client.askAssistant({ text: 'oi' }).catch((error: unknown) => error)
    expect(failure).toMatchObject({ code: 'RESPONSE_INVALID' })
    await client.markAssistantAnswerRead('a/b')

    expect(calls[1]?.url).toBe('https://api.test/client/me/assistant/questions/a%2Fb/read')
  })
})

describe('onde o assistente aparece', () => {
  test('o botão só é montado quando a empresa ligou o assistente', () => {
    const main = readSource('main.tsx')

    expect(main).toMatch(/features\.data\?\.assistantEnabled === true/u)
    expect(main).toContain('<AssistantLauncher')
  })

  test('a lista de entregas abre com situação e busca vindas do cartão', () => {
    const page = readSource('modules/deliveries/DeliveryList.page.tsx')

    expect(page).toContain('useState<DeliveryStatusFilter>(initialStatus)')
    expect(page).toContain('useState(initialSearch)')
  })
})
