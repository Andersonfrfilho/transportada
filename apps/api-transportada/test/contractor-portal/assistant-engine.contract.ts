/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1 (ADR-0118): o motor do assistente do portal, por tabela de frases. A tabela é o contrato: palavra
 * nova no vocabulário entra com frase nova aqui.
 */
import { describe, expect, test } from 'bun:test'

import { createAskContractorAssistant } from '../../src/contractor-portal/application/assistant/contractor-assistant.service.js'
import type {
  ContractorAssistantAnswer,
  ContractorAssistantCard,
} from '../../src/contractor-portal/application/assistant/contractor-assistant.types.js'
import type { AssistantIntent } from '../../src/contractor-portal/domain/assistant/assistant.constant.js'
import type {
  AssistantCity,
  AssistantQuery,
  AssistantUnansweredReason,
} from '../../src/contractor-portal/domain/assistant/assistant.types.js'
import { interpretAssistantQuestion } from '../../src/contractor-portal/domain/assistant/assistant-question-interpreter.policy.js'
import { isWithinOneEdit } from '../../src/contractor-portal/domain/assistant/assistant-text-normalizer.policy.js'
import type { ContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'

/** 03/12/2026, quinta-feira, 12:00 em Brasília. */
const NOW = new Date('2026-12-03T15:00:00.000Z')
const SCOPE_CITIES: readonly AssistantCity[] = [
  { name: 'Ribeirão Preto', state: 'SP' },
  { name: 'São José do Rio Preto', state: 'SP' },
  { name: 'Campinas', state: 'SP' },
  { name: 'Porto Seguro', state: 'BA' },
  { name: 'Bom Jesus', state: 'PI' },
  { name: 'Bom Jesus', state: 'RS' },
  { name: 'Rio Preto', state: 'MG' },
  // Fictícia: nome com palavra do vocabulário ("caminho"), para provar que palavra de cidade não aciona conceito.
  { name: 'Alto Caminho', state: 'MG' },
]
const ACCESS_KEY = '35241212345678000190550010000482131000001234'

function interpret(text: string) {
  return interpretAssistantQuestion({ now: NOW, scopeCities: SCOPE_CITIES, text })
}

/** Datas em ISO: `toMatchObject` com `Date` não compara o instante. */
function periodOf(
  text: string,
): { readonly from: string; readonly kind: string; readonly until: string } | null {
  const query = answered(text)
  if (!('period' in query) || query.period === null) return null
  return {
    from: query.period.from.toISOString(),
    kind: query.period.kind,
    until: query.period.until.toISOString(),
  }
}

function answered(text: string): AssistantQuery {
  const result = interpret(text)
  if (result.outcome !== 'answer') {
    throw new Error(`"${text}" ficou sem resposta (${result.reason}, ${result.hint})`)
  }
  return result.query
}

/** Frases que casam: [frase, intent]. Acento, erro de digitação, abreviação, série, chave, cidade, período. */
const MATCHING: readonly (readonly [string, AssistantIntent])[] = [
  // note_status
  ['cadê a nota 1234', 'note_status'],
  ['cade a nota 1234', 'note_status'],
  ['CADÊ A NF 1234?', 'note_status'],
  ['Cadê a NF-e nº 48213/1?', 'note_status'],
  ['nfe 48213-1', 'note_status'],
  ['situação da nota fiscal 48213', 'note_status'],
  ['status da nota 000123', 'note_status'],
  ['onde está a 48213', 'note_status'],
  ['rastrear nota 7788', 'note_status'],
  ['rastreio da 77889', 'note_status'],
  ['previsão da nota 1234', 'note_status'],
  ['quando chega a 48213/2', 'note_status'],
  ['andamento da danfe 5566', 'note_status'],
  ['numero 48213', 'note_status'],
  [ACCESS_KEY, 'note_status'],
  ['chave 3524 1212 3456 7800 0190 5500 1000 0482 1310 0000 1234', 'note_status'],
  ['situacao da nota fiscal eletronica 99', 'note_status'],
  ['sitaucao da nota 99', 'note_status'],
  ['sitaucao 4321', 'note_status'],
  ['posiçao da nf 4321', 'note_status'],
  // note_proof
  ['canhoto da nota 1234', 'note_proof'],
  ['canhotos da nf 1234/1', 'note_proof'],
  ['comprovante da 4455', 'note_proof'],
  ['comprovante de entrega da nota 4455', 'note_proof'],
  ['comprovnte da nota 4455', 'note_proof'],
  ['foto do canhoto nf 4455', 'note_proof'],
  // open_occurrences
  ['ocorrência da nota 55', 'open_occurrences'],
  ['ocorrencias abertas', 'open_occurrences'],
  ['ocorencia aberta', 'open_occurrences'],
  ['quais ocorrências estão pendentes', 'open_occurrences'],
  ['ocorrências deste mês', 'open_occurrences'],
  ['tem alguma avaria?', 'open_occurrences'],
  ['ocorrrencias pendentes', 'open_occurrences'],
  // late
  ['o que está atrasado', 'late'],
  ['notas atrasadas', 'late'],
  ['entregas em atraso', 'late'],
  ['atrazadas', 'late'],
  ['tem algo fora do prazo?', 'late'],
  ['atrasos em Campinas', 'late'],
  ['ATRASADOS', 'late'],
  // in_transit_today
  ['o que chega hoje', 'in_transit_today'],
  ['o que chega hj', 'in_transit_today'],
  ['entregas de hoje', 'in_transit_today'],
  ['o que está a caminho hoje', 'in_transit_today'],
  ['previsão de hoje', 'in_transit_today'],
  ['entregas de hoje em Campinas', 'in_transit_today'],
  ['chegando hoje?', 'in_transit_today'],
  // city_forecast
  ['previsão para Ribeirão Preto', 'city_forecast'],
  ['previsao ribeirao preto', 'city_forecast'],
  ['quando chega em Campinas', 'city_forecast'],
  ['o que está a caminho de São José do Rio Preto', 'city_forecast'],
  ['previsao para bom jesus rs', 'city_forecast'],
  ['previsões porto seguro', 'city_forecast'],
  // period_summary
  ['resumo do mês', 'period_summary'],
  ['resumo', 'period_summary'],
  ['resmuo do mês', 'period_summary'],
  ['resumoo da semana', 'period_summary'],
  ['relatorio do mes passado', 'period_summary'],
  ['resumo de dezembro de 2025', 'period_summary'],
  ['indicadores desta semana', 'period_summary'],
  ['relatório de ontem', 'period_summary'],
  ['desempenho de março', 'period_summary'],
  // returns
  ['devoluções do mês', 'returns'],
  ['devolucoes de março', 'returns'],
  ['notas devolvidas', 'returns'],
  ['o que foi devolvido semana passada', 'returns'],
  // city_delivery_time
  ['quanto demora para Campinas', 'city_delivery_time'],
  ['quanto tempo leva pra são josé do rio preto', 'city_delivery_time'],
  ['tempo médio ribeirão preto', 'city_delivery_time'],
  ['demora quanto pra porto seguro?', 'city_delivery_time'],
  // help
  ['ajuda', 'help'],
  ['ajdua', 'help'],
  ['Ajuda!', 'help'],
  ['menu', 'help'],
  ['oi', 'help'],
  ['bom dia', 'help'],
  ['o que você sabe?', 'help'],
  ['opções', 'help'],
  ['obrigado', 'help'],
  ['ola, tudo bem?', 'help'],
  // Decisão do dono (T4.2): cumprimento e agradecimento sozinhos são ajuda, nunca fila.
  ['tudo bem', 'help'],
  // Revisão do architect (T4.1): pontuação, formato do DANFE, vocabulário.
  ['cadê a nota 1234.', 'note_status'],
  ['Bom dia, a nota 48213, chegou?', 'note_status'],
  ['cadê a NF 000.048.213', 'note_status'],
  ['quando recebo a nota 1234', 'note_status'],
  ['qual o prazo de entrega para Campinas', 'city_delivery_time'],
  ['mercadoria avariada', 'open_occurrences'],
  ['resumo da semana anterior', 'period_summary'],
]

/** Frases que não casam: [frase, motivo]. Vão para a fila. */
const NOT_MATCHING: readonly (readonly [string, AssistantUnansweredReason])[] = [
  ['', 'empty'],
  ['   ?!  ', 'empty'],
  ['qual o valor do frete', 'blocked_topic'],
  ['quero falar com um atendente', 'no_intent'],
  ['oi, quero falar com um atendente', 'no_intent'],
  ['rs: previsao para bom jesus', 'ambiguous_city'],
  ['segunda via do boleto', 'blocked_topic'],
  ['oi, e o boleto?', 'blocked_topic'],
  ['1234', 'no_intent'],
  ['asdfgh', 'no_intent'],
  ['o que foi entregue hoje', 'no_intent'],
  ['cancelar o pedido', 'blocked_topic'],
  ['preciso de nota de serviço', 'missing_note'],
  ['status da nota', 'missing_note'],
  ['canhoto', 'missing_note'],
  ['nota do cnpj 12.345.678/0001-90', 'missing_note'],
  ['previsão', 'missing_city'],
  ['previsão para Curitiba', 'missing_city'],
  ['quanto demora para Manaus', 'missing_city'],
  ['previsao para bom jesus', 'ambiguous_city'],
  ['previsão para Campinas e Ribeirão Preto', 'ambiguous_city'],
  // Revisão do architect (T4.1): assunto fora do motor com número de nota não é a situação da nota.
  ['quero cancelar a nota 1234', 'blocked_topic'],
  ['boleto da nota 1234', 'blocked_topic'],
  ['xml da nota 1234', 'blocked_topic'],
  ['emitir carta de correção da nota 1234', 'blocked_topic'],
  ['quanto custou o frete da nota 1234', 'blocked_topic'],
  ['qual o valor da nota de 1500 reais', 'blocked_topic'],
  ['nao quero ver atrasadas, quero o boleto', 'blocked_topic'],
  ['previsão para 2027', 'missing_city'],
  ['cadê o pedido 123456', 'missing_note'],
  ['nf 12345678/0001-90', 'missing_note'],
  ['qual o número da minha nota?', 'missing_note'],
  ['o caminhão de hoje quebrou', 'no_intent'],
  ['o que chegou hoje', 'no_intent'],
  ['quantas entregas fizemos hoje', 'no_intent'],
  ['tive um problema para acessar o portal', 'no_intent'],
  // Decisão do dono (T4.2): "problema" sozinho não é ocorrência.
  ['problema', 'no_intent'],
  ['resumo dos últimos 3 meses', 'unsupported_period'],
  ['resumo do mês que vem', 'unsupported_period'],
  ['o que chega amanhã', 'unsupported_period'],
  ['previsão para Bom Jesus se possível', 'ambiguous_city'],
  ['cota 1234', 'no_intent'],
]

describe('assistente do portal — tabela de frases (spec 354 T4.1, CA07)', () => {
  test('a tabela tem o tamanho que a task pede (≥ 60 que casam, ≥ 15 que não casam)', () => {
    expect(MATCHING.length).toBeGreaterThanOrEqual(60)
    expect(NOT_MATCHING.length).toBeGreaterThanOrEqual(15)
  })

  for (const [text, intent] of MATCHING) {
    test(`"${text}" → ${intent}`, () => {
      expect(answered(text).intent).toBe(intent)
    })
  }

  for (const [text, reason] of NOT_MATCHING) {
    test(`"${text}" → sem resposta (${reason})`, () => {
      const result = interpret(text)
      expect(result.outcome).toBe('unanswered')
      if (result.outcome === 'unanswered') expect(result.reason).toBe(reason)
    })
  }
})

describe('assistente do portal — entidades', () => {
  test('número com série, zeros à esquerda fora, nas duas grafias de série', () => {
    expect(answered('Cadê a NF-e nº 48213/1?')).toEqual({
      intent: 'note_status',
      note: { kind: 'number', number: '48213', series: '1' },
    })
    expect(answered('nfe 048213-001')).toEqual({
      intent: 'note_status',
      note: { kind: 'number', number: '48213', series: '1' },
    })
  })

  test('número do DANFE com pontos e série dita à parte', () => {
    expect(answered('nota nº 000.048.213 série 001')).toEqual({
      intent: 'note_status',
      note: { kind: 'number', number: '48213', series: '1' },
    })
    expect(answered('notas 1234, 5678 e 9012')).toEqual({
      intent: 'note_status',
      note: { kind: 'number', number: '1234', series: null },
    })
  })

  test('chave de acesso em grupos de 4 vira os 44 dígitos', () => {
    expect(answered('chave 3524 1212 3456 7800 0190 5500 1000 0482 1310 0000 1234')).toEqual({
      intent: 'note_status',
      note: { accessKey: ACCESS_KEY, kind: 'access_key' },
    })
  })

  test('43 ou 45 dígitos não são chave', () => {
    expect(interpret(`nota ${ACCESS_KEY.slice(1)}`).outcome).toBe('unanswered')
    expect(interpret(`nota ${ACCESS_KEY}5`).outcome).toBe('unanswered')
  })

  test('data, hora e valor não viram número de nota', () => {
    for (const text of [
      'onde está a entrega de 01/12/2026',
      'cadê o que saiu às 14:30',
      'status de 1.234,56',
    ]) {
      const result = interpret(text)
      expect(
        result.outcome === 'answer' && 'note' in result.query && result.query.note !== null,
      ).toBe(false)
    }
  })

  test('período em dias civis de Brasília', () => {
    expect(periodOf('o que chega hoje')).toEqual({
      from: '2026-12-03T03:00:00.000Z',
      kind: 'today',
      until: '2026-12-04T03:00:00.000Z',
    })
    expect(periodOf('relatório de ontem')).toEqual({
      from: '2026-12-02T03:00:00.000Z',
      kind: 'yesterday',
      until: '2026-12-03T03:00:00.000Z',
    })
    // 03/12/2026 é quinta: a semana começa na segunda, 30/11.
    expect(periodOf('resumo desta semana')).toEqual({
      from: '2026-11-30T03:00:00.000Z',
      kind: 'this_week',
      until: '2026-12-07T03:00:00.000Z',
    })
    expect(periodOf('devoluções da semana passada')).toEqual({
      from: '2026-11-23T03:00:00.000Z',
      kind: 'last_week',
      until: '2026-11-30T03:00:00.000Z',
    })
    expect(periodOf('resumo do mês')).toEqual({
      from: '2026-12-01T03:00:00.000Z',
      kind: 'this_month',
      until: '2027-01-01T03:00:00.000Z',
    })
    expect(periodOf('devoluções do mês passado')).toEqual({
      from: '2026-11-01T03:00:00.000Z',
      kind: 'last_month',
      until: '2026-12-01T03:00:00.000Z',
    })
    expect(periodOf('resumo do mês de novembro')).toEqual({
      from: '2026-11-01T03:00:00.000Z',
      kind: 'month',
      until: '2026-12-01T03:00:00.000Z',
    })
    expect(periodOf('resumo da última semana')?.kind).toBe('last_week')
    expect(periodOf('resumo da semana anterior')?.kind).toBe('last_week')
    expect(periodOf('resumo de dezembro de 2025')).toEqual({
      from: '2025-12-01T03:00:00.000Z',
      kind: 'month',
      until: '2026-01-01T03:00:00.000Z',
    })
  })

  test('mês sem ano é o último que já começou; o de janeiro passa o ano', () => {
    const inFebruary = interpretAssistantQuestion({
      now: new Date('2026-02-10T15:00:00.000Z'),
      scopeCities: [],
      text: 'resumo de março',
    })
    if (inFebruary.outcome !== 'answer' || !('period' in inFebruary.query))
      throw new Error('sem período')
    expect(inFebruary.query.period?.from.toISOString()).toBe('2025-03-01T03:00:00.000Z')
    const inJanuary = interpretAssistantQuestion({
      now: new Date('2026-01-10T15:00:00.000Z'),
      scopeCities: [],
      text: 'resumo do mês passado',
    })
    if (inJanuary.outcome !== 'answer' || !('period' in inJanuary.query))
      throw new Error('sem período')
    expect(inJanuary.query.period?.from.toISOString()).toBe('2025-12-01T03:00:00.000Z')
  })

  test('ano ao lado do nome do mês não vira número de nota', () => {
    expect(answered('ocorrências de março de 2026')).toEqual({
      intent: 'open_occurrences',
      note: null,
      period: {
        from: new Date('2026-03-01T03:00:00.000Z'),
        kind: 'month',
        until: new Date('2026-04-01T03:00:00.000Z'),
      },
    })
    expect(periodOf('ocorrências de março de 2026')?.from).toBe('2026-03-01T03:00:00.000Z')
  })

  test('cidade: a mais longa vence, UF desempata, palavra de cidade não aciona conceito', () => {
    expect(answered('previsão para São José do Rio Preto')).toEqual({
      city: { name: 'São José do Rio Preto', state: 'SP' },
      intent: 'city_forecast',
    })
    expect(answered('previsao para bom jesus rs')).toEqual({
      city: { name: 'Bom Jesus', state: 'RS' },
      intent: 'city_forecast',
    })
    expect(interpret('alto caminho').outcome).toBe('unanswered')
    expect(answered('previsão para alto caminho')).toEqual({
      city: { name: 'Alto Caminho', state: 'MG' },
      intent: 'city_forecast',
    })
  })

  test('assinatura: sem palavras vazias, ordenada, número vira #', () => {
    expect(interpret('Cadê a nota 1234?').signature).toBe('# cade nota')
    expect(interpret('cade nota 98').signature).toBe(interpret('Cadê a nota 1234?').signature)
    expect(interpret('qual o valor do frete').signature).toBe('frete valor')
    expect(interpret('situação da nota fiscal 48213').signature).toBe('# nota situacao')
  })

  test('distância de edição ≤ 1 com transposição', () => {
    expect(isWithinOneEdit('sitaucao', 'situacao')).toBe(true)
    expect(isWithinOneEdit('atrasdo', 'atrasado')).toBe(true)
    expect(isWithinOneEdit('situacoa', 'situacao')).toBe(true)
    expect(isWithinOneEdit('sitacoa', 'situacao')).toBe(false)
  })
})

const COMPANY_CONTEXT = {
  companyId: '00000000-0000-4000-8000-000000000001',
} as unknown as CompanyContext
const OWN_SCOPE: ContractorScope = { contractorIds: ['contractor-own'], taxIds: ['11111111000111'] }
const OTHER_TAX_ID = '22222222000122'

type FakeNote = { readonly accessKey: string; readonly number: string; readonly taxId: string }
const NOTES: readonly FakeNote[] = [
  { accessKey: ACCESS_KEY, number: '1234', taxId: '11111111000111' },
  {
    accessKey: '35241222222222000122550010000999991000009999',
    number: '9999',
    taxId: OTHER_TAX_ID,
  },
]

/** Respondedor de referência: como a T4.2 deve responder, só com o recorte recebido. */
function createScopedResponder(seen: ContractorScope[]) {
  return {
    answer: async (params: {
      readonly query: AssistantQuery
      readonly scope: ContractorScope
    }): Promise<ContractorAssistantAnswer> => {
      seen.push(params.scope)
      const note = 'note' in params.query ? params.query.note : null
      const found = NOTES.filter(
        (item) =>
          params.scope.taxIds.includes(item.taxId) &&
          note !== null &&
          (note.kind === 'access_key'
            ? item.accessKey === note.accessKey
            : item.number === note.number),
      )
      const cards: ContractorAssistantCard[] =
        found.length === 0
          ? [{ type: 'note_not_found' }]
          : found.map((item) => ({
              accessKey: item.accessKey,
              action: 'open-delivery',
              deliveredAt: null,
              estimatedArrivalAt: null,
              number: item.number,
              series: '1',
              stage: 'transit',
              type: 'delivery',
            }))
      return { cards, intent: params.query.intent, suggestions: [] }
    },
  }
}

describe('assistente do portal — recorte (ADR-0050 §2)', () => {
  test('a consulta montada pelo motor não leva documento, empresa nem contratante digitados', () => {
    const result = interpret(
      `cadê a nota 9999 do cnpj 22.222.222/0001-22 contractor-other ${OTHER_TAX_ID}`,
    )
    const serialized = JSON.stringify(result.outcome === 'answer' ? result.query : result)
    expect(serialized).not.toContain('22222222')
    expect(serialized).not.toContain('contractor')
    expect(serialized).not.toContain('company')
  })

  test('nota de outro contratante responde igual a nota que não existe, e o recorte é o da conta', async () => {
    const seen: ContractorScope[] = []
    const ask = createAskContractorAssistant({
      cities: { listScopeCities: async () => SCOPE_CITIES },
      clock: () => NOW,
      responder: createScopedResponder(seen),
    })
    const other = await ask({
      context: COMPANY_CONTEXT,
      scope: OWN_SCOPE,
      text: `cadê a nota 9999 cnpj ${OTHER_TAX_ID}`,
    })
    const missing = await ask({
      context: COMPANY_CONTEXT,
      scope: OWN_SCOPE,
      text: 'cadê a nota 5555',
    })
    const own = await ask({ context: COMPANY_CONTEXT, scope: OWN_SCOPE, text: 'cadê a nota 1234' })

    expect(other).toEqual(missing)
    expect(other).toEqual({
      answer: { cards: [{ type: 'note_not_found' }], intent: 'note_status', suggestions: [] },
      outcome: 'answered',
    })
    expect(own.outcome === 'answered' && own.answer.cards[0]).toMatchObject({
      accessKey: ACCESS_KEY,
      type: 'delivery',
    })
    expect(seen.every((scope) => scope === OWN_SCOPE)).toBe(true)
  })

  test('cidade fora do recorte não é reconhecida: vai para a fila, não responde', async () => {
    const ask = createAskContractorAssistant({
      cities: { listScopeCities: async () => [{ name: 'Campinas', state: 'SP' }] },
      clock: () => NOW,
      responder: createScopedResponder([]),
    })
    const result = await ask({
      context: COMPANY_CONTEXT,
      scope: OWN_SCOPE,
      text: 'previsão para Ribeirão Preto',
    })
    expect(result).toMatchObject({
      draft: { hint: 'city_forecast', reason: 'missing_city' },
      outcome: 'unanswered',
    })
  })

  test('sem resposta: rascunho da fila com texto normalizado, palavras e assinatura; responder não é chamado', async () => {
    const seen: ContractorScope[] = []
    const ask = createAskContractorAssistant({
      cities: { listScopeCities: async () => [] },
      clock: () => NOW,
      responder: createScopedResponder(seen),
    })
    const result = await ask({
      context: COMPANY_CONTEXT,
      scope: OWN_SCOPE,
      text: 'Qual o valor do FRETE?',
    })
    expect(result).toEqual({
      draft: {
        hint: null,
        normalizedText: 'qual o valor do frete',
        reason: 'blocked_topic',
        signature: 'frete valor',
        tokens: ['qual', 'o', 'valor', 'do', 'frete'],
      },
      outcome: 'unanswered',
      suggestions: [
        'late',
        'in_transit_today',
        'open_occurrences',
        'period_summary',
        'returns',
        'help',
      ],
    })
    expect(seen).toHaveLength(0)
  })
})
