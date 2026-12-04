/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1 (ADR-0118): o vocabulário fechado do assistente do portal. Tudo aqui é dado versionado: palavra nova é
 * linha nova nesta tabela e frase nova no contrato `test/contractor-portal/assistant-engine.contract.ts`.
 */

/** Os 10 intents da A2, na ordem da tabela da spec (a prioridade real mora em `ASSISTANT_INTENT_RULES`). */
export const ASSISTANT_INTENTS = [
  'note_status',
  'late',
  'in_transit_today',
  'city_forecast',
  'open_occurrences',
  'note_proof',
  'period_summary',
  'returns',
  'city_delivery_time',
  'help',
] as const
export type AssistantIntent = (typeof ASSISTANT_INTENTS)[number]

/** Teto do texto da pergunta (A1); a rota recusa acima disso, o motor corta por defesa. */
export const ASSISTANT_QUESTION_MAX_LENGTH = 300

/** A2: quantas notas a busca por número devolve (número repetido em séries diferentes) e o teto das listas. */
export const ASSISTANT_NOTE_MATCH_LIMIT = 5
export const ASSISTANT_LIST_LIMIT = 10

/** Tolerância de digitação (A1): distância ≤ 1 só em palavras com 5+ letras, contra as formas exatas abaixo. */
export const ASSISTANT_TYPO_MIN_LENGTH = 5

/**
 * Conceitos: a pergunta vira um conjunto deles. `words` casa a palavra inteira (e serve de alvo da tolerância de
 * digitação); `prefixes` casa o começo da palavra ("atrasad*"). Frases de mais de uma palavra são reescritas antes
 * por `ASSISTANT_PHRASES`.
 */
export const ASSISTANT_CONCEPTS = {
  arrive: { prefixes: ['cheg'], words: [] },
  /**
   * Assunto que o motor não responde (financeiro, fiscal, cancelamento). Presente, a pergunta vai para a fila mesmo com
   * número de nota: "boleto da nota 1234" não é a situação da nota 1234.
   */
  blocker: {
    prefixes: ['cancel', 'correc', 'pagament', 'fatur'],
    words: [
      'boleto',
      'boletos',
      'xml',
      'carta',
      'frete',
      'valor',
      'cte',
      'reais',
      'preco',
      'custo',
      'custou',
      'pagar',
      'nfse',
    ],
  },
  delivered: {
    prefixes: [],
    words: [
      'entregue',
      'entregues',
      'entregou',
      'entregaram',
      'chegou',
      'chegaram',
      'fizemos',
      'entreguei',
    ],
  },
  delivery: {
    prefixes: [],
    words: [
      'entrega',
      'entregas',
      'carga',
      'cargas',
      'mercadoria',
      'mercadorias',
      'pedido',
      'pedidos',
    ],
  },
  duration: {
    prefixes: ['demor'],
    words: ['tempo', 'leva', 'levam', 'levar', 'tempomedio', 'prazo'],
  },
  forecast: { prefixes: ['previs', 'previst'], words: ['eta', 'quando'] },
  greeting: {
    prefixes: [],
    words: [
      'oi',
      'ola',
      'bomdia',
      'boatarde',
      'boanoite',
      'opa',
      'obrigado',
      'obrigada',
      'valeu',
      'tudobem',
    ],
  },
  help: { prefixes: [], words: ['ajuda', 'help', 'menu', 'opcoes', 'comandos'] },
  late: { prefixes: ['atrasad'], words: ['atraso', 'atrasos', 'foradoprazo'] },
  note: { prefixes: [], words: ['nota', 'notas', 'nf', 'nfe', 'nfes', 'danfe', 'danfes'] },
  occurrence: { prefixes: ['ocorrenc'], words: ['avaria', 'avarias', 'avariada', 'avariadas'] },
  open: { prefixes: ['pendent', 'pendenc'], words: ['aberta', 'abertas', 'aberto', 'abertos'] },
  proof: {
    prefixes: ['canhot', 'comprovant'],
    words: ['assinatura', 'recibo', 'foto', 'fotos'],
  },
  returns: { prefixes: ['devol'], words: [] },
  status: {
    prefixes: ['rastre'],
    words: ['cade', 'onde', 'situacao', 'status', 'andamento', 'posicao'],
  },
  summary: {
    prefixes: ['relatori', 'indicador'],
    words: ['resumo', 'balanco', 'desempenho'],
  },
  transit: { prefixes: [], words: ['caminho', 'transito', 'rota', 'saiu', 'sairam'] },
} as const satisfies Readonly<
  Record<string, { readonly prefixes: readonly string[]; readonly words: readonly string[] }>
>
export type AssistantConcept = keyof typeof ASSISTANT_CONCEPTS

/**
 * Sinônimos e abreviações (A1), aplicados sobre o texto já normalizado e antes de separar as palavras. A chave é a
 * expressão (palavras inteiras), o valor a forma canônica. Mais longas primeiro, para "nota fiscal eletronica" não
 * virar "nota eletronica".
 */
export const ASSISTANT_PHRASES: Readonly<Record<string, string>> = {
  'bom dia': 'bomdia',
  'boa noite': 'boanoite',
  'boa tarde': 'boatarde',
  'fora do prazo': 'foradoprazo',
  hj: 'hoje',
  'mes passado': 'mespassado',
  'que vem': 'quevem',
  'semana anterior': 'semana passada',
  'tudo bem': 'tudobem',
  'ultima semana': 'semana passada',
  'nf e': 'nfe',
  'nota fiscal': 'nota',
  'nota fiscal eletronica': 'nota',
  'o que voce sabe': 'ajuda',
  'quanto tempo': 'tempo',
  'tempo medio': 'tempomedio',
  'ultimo mes': 'mespassado',
}

/** Palavras vazias: fora da assinatura de agrupamento (A4). */
export const ASSISTANT_STOPWORDS: ReadonlySet<string> = new Set([
  'a',
  'as',
  'com',
  'da',
  'das',
  'de',
  'do',
  'dos',
  'e',
  'em',
  'esta',
  'esse',
  'essa',
  'este',
  'eu',
  'meu',
  'meus',
  'minha',
  'minhas',
  'n',
  'na',
  'nas',
  'no',
  'nos',
  'o',
  'os',
  'para',
  'pra',
  'por',
  'qual',
  'quais',
  'que',
  'um',
  'uma',
])

/**
 * Palavras reais que ficam a uma letra de uma palavra do vocabulário e não são erro de digitação dela: "quanto" não é
 * "quando", "perdido" não é "pedido". Só tiram a tolerância; a palavra exata continua valendo onde estiver.
 */
export const ASSISTANT_TYPO_EXCLUDED: ReadonlySet<string> = new Set([
  'alerta',
  'caminhao',
  'caminhoes',
  'numero',
  'cargo',
  'perdido',
  'quantas',
  'quanto',
  'quantos',
  'recebe',
  'recebi',
  'recebo',
])

/**
 * Período que o motor não sabe montar ("últimos 3 meses", "amanhã", "mês que vem"). Responder com o padrão de 30 dias
 * seria resposta errada com confiança: a pergunta vai para a fila (`unsupported_period`).
 */
export const ASSISTANT_UNSUPPORTED_PERIOD_WORDS: ReadonlySet<string> = new Set([
  'amanha',
  'ano',
  'anos',
  'meses',
  'proxima',
  'proximo',
  'retrasada',
  'retrasado',
  'semanas',
  'quevem',
])

/** Meses por extenso (A1). Abreviações ("set", "out", "mar") ficam de fora de propósito: são palavras comuns. */
export const ASSISTANT_MONTHS: Readonly<Record<string, number>> = {
  abril: 4,
  agosto: 8,
  dezembro: 12,
  fevereiro: 2,
  janeiro: 1,
  julho: 7,
  junho: 6,
  maio: 5,
  marco: 3,
  novembro: 11,
  outubro: 10,
  setembro: 9,
}

/** Sugestões que o portal mostra (o texto delas mora no `assistant.locale.json` do portal). */
export const ASSISTANT_SUGGESTION_IDS = [
  'late',
  'in_transit_today',
  'open_occurrences',
  'period_summary',
  'returns',
  'help',
] as const
export type AssistantSuggestionId = (typeof ASSISTANT_SUGGESTION_IDS)[number]
