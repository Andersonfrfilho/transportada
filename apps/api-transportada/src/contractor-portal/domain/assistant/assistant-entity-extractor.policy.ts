/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.1 (ADR-0118 §1): entidades da pergunta — nota (número com série ou chave de acesso), período e cidade.
 *
 * Recorte (ADR-0050 §2): nada aqui vira escopo. CNPJ/CPF digitado não casa como número (os limites do número recusam
 * ponto, barra e hífen vizinhos), e cidade só é reconhecida se estiver na lista `scopeCities` que o caso de uso tirou
 * do recorte da conta. Cidade de outro contratante simplesmente não existe para o motor.
 */
import { ASSISTANT_UNSUPPORTED_PERIOD_WORDS, type AssistantConcept } from './assistant.constant.js'
import {
  collectAssistantConcepts,
  normalizeAssistantText,
} from './assistant-text-normalizer.policy.js'
import type {
  AssistantCity,
  AssistantEntities,
  AssistantNoteReference,
  ExtractAssistantEntitiesParams,
} from './assistant.types.js'
import { resolveAssistantPeriod } from './assistant-period.policy.js'

/** 44 dígitos, aceitando espaço, ponto ou hífen entre eles (a chave impressa no DANFE vem em grupos de 4). */
const ACCESS_KEY = /(?<!\d[ .-]?)\d(?:[ .-]?\d){43}(?![ .-]?\d)/u
/** "nota 48213", "nf-e 48213/1", "nota fiscal n. 48213-1", "numero 48213", "danfe 48213". */
const NOTE_AFTER_KEYWORD =
  /\b(?:notas?(?: fiscal)?(?: eletronica)?|nf-?e|nf|danfe|numero|n\.?)\s*(?:n\.?\s*|numero\s*)?(?:(?:de|da|do)\s+)?#?\s*(\d{1,9})(?:\s*[/-]\s*(\d{1,3}))?(?!\d|[.,]\d)/u
/**
 * Número solto de 3 a 9 dígitos que não é pedaço de data, hora, valor nem telefone; nem número de pedido de compra
 * nem a série dita à parte ("série 001"). Ponto ou vírgula de fim de frase depois dele vale.
 */
const BARE_NUMBER =
  /(?<![\d/.,:-]|pedidos?\s|serie\s|oc\s)(\d{3,9})(?:\s*\/\s*(\d{1,3}))?(?![\d/:-]|[.,]\d)/u
/** "série 001" dita depois do número. */
const SERIES_AFTER_KEYWORD = /\bserie\s*(\d{1,3})(?!\d)/u
/** O número da NF-e como sai impresso no DANFE: "000.048.213". */
const DANFE_NUMBER = /(?<![\d.])(\d{3})\.(\d{3})\.(\d{3})(?![\d.])/gu
/** CNPJ (com barra) e CPF formatados: apagados antes de procurar número, nunca viram nota nem recorte. */
const TAX_ID = /(?<!\d)(?:\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2})(?!\d)/gu
/** Ano solto não é nota ("previsão para 2027"); "nota 2026" com palavra-chave continua valendo. */
const YEAR = /^20\d{2}$/u
/** Número solto só vale como nota quando a pergunta é sobre uma nota ("cadê a 48213"); "48213" sozinho não é. */
const BARE_NUMBER_CONCEPTS: readonly AssistantConcept[] = [
  'arrive',
  'forecast',
  'note',
  'occurrence',
  'proof',
  'status',
]

function stripLeadingZeros(value: string): string {
  return value.replace(/^0+(?=\d)/u, '')
}

function toNumberReference(params: {
  readonly match: RegExpExecArray | null
  readonly raw: string
}): AssistantNoteReference | null {
  const number = params.match?.[1]
  if (number === undefined) return null
  const series = params.match?.[2] ?? SERIES_AFTER_KEYWORD.exec(params.raw)?.[1]
  return {
    kind: 'number',
    number: stripLeadingZeros(number),
    series: series === undefined ? null : stripLeadingZeros(series),
  }
}

function extractNote(params: {
  readonly allowBareNumber: boolean
  readonly text: string
}): AssistantNoteReference | null {
  const raw = params.text.replace(TAX_ID, ' ').replace(DANFE_NUMBER, '$1$2$3')
  const accessKey = ACCESS_KEY.exec(raw)?.[0]
  if (accessKey !== undefined)
    return { accessKey: accessKey.replace(/\D/gu, ''), kind: 'access_key' }

  const afterKeyword = toNumberReference({ match: NOTE_AFTER_KEYWORD.exec(raw), raw })
  if (afterKeyword !== null) return afterKeyword
  if (!params.allowBareNumber) return null

  const bare = toNumberReference({ match: BARE_NUMBER.exec(raw), raw })
  if (bare?.kind === 'number' && YEAR.test(bare.number)) return null
  return bare
}

type CityGroup = {
  /** Mesma grafia em UFs diferentes ("Bom Jesus" PI e RS): a UF dita na pergunta desempata. */
  readonly cities: readonly AssistantCity[]
  readonly tokens: readonly string[]
}

function groupByName(scopeCities: readonly AssistantCity[]): readonly CityGroup[] {
  const groups = new Map<string, { cities: AssistantCity[]; tokens: readonly string[] }>()
  for (const city of scopeCities) {
    const tokens = city.tokens ?? normalizeAssistantText(city.name).tokens
    if (tokens.length === 0) continue
    const key = tokens.join(' ')
    const group = groups.get(key) ?? { cities: [], tokens }
    group.cities.push(city)
    groups.set(key, group)
  }
  // A mais longa primeiro: "sao jose do rio preto" consome as palavras antes de "rio preto" tentar.
  return [...groups.values()].toSorted((left, right) => right.tokens.length - left.tokens.length)
}

function findSpan(params: {
  readonly consumed: ReadonlySet<number>
  readonly needle: readonly string[]
  readonly tokens: readonly string[]
}): readonly number[] | null {
  for (let at = 0; at + params.needle.length <= params.tokens.length; at += 1) {
    const span = params.needle.map((_, offset) => at + offset)
    if (span.some((index) => params.consumed.has(index))) continue
    if (params.needle.every((token, offset) => params.tokens[at + offset] === token)) return span
  }
  return null
}

/** Só a UF logo depois do nome desempata: "se", "to", "pa" soltos na frase são palavras, não Sergipe. */
function narrowByState(
  cities: readonly AssistantCity[],
  stateToken: string | undefined,
): readonly AssistantCity[] {
  const said = cities.filter((city) => city.state.trim().toLowerCase() === stateToken)
  return said.length > 0 ? said : cities
}

/** Cidades do recorte citadas na pergunta e as posições das palavras que elas ocupam. */
function extractCities(params: {
  readonly scopeCities: readonly AssistantCity[]
  readonly tokens: readonly string[]
}): { readonly cities: readonly AssistantCity[]; readonly consumed: ReadonlySet<number> } {
  const consumed = new Set<number>()
  const cities: AssistantCity[] = []
  for (const group of groupByName(params.scopeCities)) {
    const span = findSpan({ consumed, needle: group.tokens, tokens: params.tokens })
    if (span === null) continue
    for (const index of span) consumed.add(index)
    const after = (span.at(-1) ?? -1) + 1
    cities.push(...narrowByState(group.cities, params.tokens[after]))
  }
  return { cities, consumed }
}

export function extractAssistantEntities(
  params: ExtractAssistantEntitiesParams,
): AssistantEntities {
  const { normalized } = params
  const { cities, consumed } = extractCities({
    scopeCities: params.scopeCities,
    tokens: normalized.tokens,
  })
  // Palavra de nome de cidade ("Porto Seguro", "Entre Rios") não conta como palavra da pergunta.
  const concepts = collectAssistantConcepts(
    normalized.tokens.filter((_, index) => !consumed.has(index)),
  )
  const allowBareNumber = BARE_NUMBER_CONCEPTS.some((concept) => concepts.has(concept))
  return {
    cities,
    concepts,
    note: extractNote({ allowBareNumber, text: normalized.raw }),
    period: resolveAssistantPeriod({ now: params.now, tokens: normalized.tokens }),
    unsupportedPeriod: normalized.tokens.some((token) =>
      ASSISTANT_UNSUPPORTED_PERIOD_WORDS.has(token),
    ),
  }
}
