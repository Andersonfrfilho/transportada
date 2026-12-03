/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T6 (D7–D11): a contratante pergunta pelo WhatsApp, **em conversa direta**, sobre as notas dela. Esta política
 * é pura: lê a pergunta, traduz a situação da nota para a língua da contratante (o mesmo vocabulário do portal,
 * `apps/frontend-client/src/modules/deliveries/shared/deliveryStatus.service.ts`) e escolhe quais notas entram na
 * resposta. Quem decide **quais notas são dela** é a consulta do portal, pelo vínculo da conta (ADR-0050 §2/§4); aqui
 * só se filtra o que ela já devolveu.
 *
 * Só leitura e lista fechada: situação, previsão e quando foi entregue. Sem motorista, placa, endereço nem valor.
 */
import { foldAssistantText } from './assistant/assistant-text-normalizer.policy.js'
import type { ContractorDelivery } from '../application/contractor-portal.types.js'

/** O fuso da operação: a previsão e o "hoje" da contratante são de Brasília, não do servidor. */
export const CONTRACTOR_WHATSAPP_TIME_ZONE = 'America/Sao_Paulo'

/** Quantas notas cabem na resposta de "minhas entregas de hoje"; o resto vira "e mais N no portal". */
export const CONTRACTOR_WHATSAPP_LIST_LIMIT = 10

/** Mais que isso para o mesmo número já é o mesmo número em séries/emitentes diferentes demais para uma mensagem. */
export const CONTRACTOR_WHATSAPP_NOTE_MATCH_LIMIT = 5

/**
 * D11: teto por telefone. Uma pessoa perguntando nota a nota cabe; um robô varrendo números, não. Acima dele a
 * mensagem segue para a caixa do escritório, como antes da spec, sem resposta do bot.
 */
export const CONTRACTOR_WHATSAPP_RATE_LIMIT = { maxRequests: 20, windowMs: 10 * 60_000 } as const

export type ContractorWhatsAppQuery =
  | { readonly kind: 'access_key'; readonly accessKey: string }
  | { readonly kind: 'help' }
  | { readonly kind: 'note'; readonly number: string; readonly series: null | string }
  | { readonly kind: 'today' }

export type ContractorDeliveryStage =
  | 'delivered'
  | 'received'
  | 'returned'
  | 'separating'
  | 'transit'

/** As palavras do portal (`toDeliveryView`), nunca as do galpão (`separating`, `loaded`). */
export const CONTRACTOR_DELIVERY_STAGE_LABEL: Readonly<Record<ContractorDeliveryStage, string>> = {
  delivered: 'Entregue',
  received: 'Recebida',
  returned: 'Devolvida',
  separating: 'Em separação',
  transit: 'A caminho',
}

const HELP_WORDS: ReadonlySet<string> = new Set(['menu', 'ajuda', 'opcoes', 'help'])

/** "nota 48213", "NF 48213/1", "nf-e nº 48213", "nota fiscal 48213-1". */
const NOTE_AFTER_KEYWORD =
  /\b(?:nota(?:\s+fiscal)?|nfe|nf-e|nf)\s*(?:n[o.º°]?\.?\s*)?(?:de\s+)?#?\s*(\d{1,9})(?:\s*[/-]\s*(\d{1,3}))?(?!\d)/u
/** "cadê a 48213?", "previsão da 48213/1": número de 3 a 9 dígitos que não é pedaço de data nem de telefone. */
const QUESTION_WORDS = /\b(?:cade|onde|situacao|status|previsao|rastre\w*|chega\w*|saiu)\b/u
const BARE_NUMBER = /(?<![\d/.-])(\d{3,9})(?:\s*\/\s*(\d{1,3}))?(?![\d/.-])/u
const ACCESS_KEY = /(?<!\d)(\d{44})(?!\d)/u
const LIST_NOUNS = /\b(?:entregas|notas|cargas|pedidos)\b/u
const LIST_SCOPE = /\b(?:hoje|minhas|nossas|meus|nossos|do dia)\b/u

/** Minúsculas, sem acento e com espaços simples: "Cadê a NF-e nº 48213?" → "cade a nf-e nº 48213?". */
export function normalizeContractorWhatsAppText(text: string): string {
  return foldAssistantText(text)
}

/**
 * O que a contratante perguntou, ou `null` quando não é pergunta de entrega. `null` é o caso comum e é seguro: a
 * mensagem segue para a conversa/caixa do escritório exatamente como antes desta spec (resposta de ocorrência,
 * "obrigado", boleto). Por isso a leitura é conservadora: número solto sem palavra de pergunta não é consulta.
 */
export function parseContractorWhatsAppQuery(text: string): ContractorWhatsAppQuery | null {
  const normalized = normalizeContractorWhatsAppText(text)
  if (normalized === '') return null

  const word = normalized.replace(/[^\p{L}\p{N}\s]/gu, '').trim()
  if (HELP_WORDS.has(word)) return { kind: 'help' }

  const compact = normalized.replace(/[\s.]/gu, '')
  const accessKey = ACCESS_KEY.exec(compact)?.[1]
  if (accessKey !== undefined) return { accessKey, kind: 'access_key' }

  const afterKeyword = NOTE_AFTER_KEYWORD.exec(normalized)
  if (afterKeyword?.[1] !== undefined) {
    return { kind: 'note', number: afterKeyword[1], series: afterKeyword[2] ?? null }
  }

  if (QUESTION_WORDS.test(normalized)) {
    const bare = BARE_NUMBER.exec(normalized)
    if (bare?.[1] !== undefined) return { kind: 'note', number: bare[1], series: bare[2] ?? null }
  }

  if (LIST_NOUNS.test(normalized) && LIST_SCOPE.test(normalized)) return { kind: 'today' }

  return null
}

/** Espelho de `toDeliveryView` do portal: a mesma nota tem a mesma situação no portal e no WhatsApp. */
export function toContractorDeliveryStage(delivery: ContractorDelivery): ContractorDeliveryStage {
  if (delivery.separationStatus === 'returned') return 'returned'
  if (delivery.deliveredAt !== null || delivery.separationStatus === 'delivered') return 'delivered'
  if (delivery.tripStatus === 'dispatched' || delivery.tripStatus === 'in_transit') return 'transit'
  if (delivery.separationStatus !== null) return 'separating'
  return 'received'
}

function withoutLeadingZeros(value: string): string {
  return value.replace(/^0+(?=\d)/u, '')
}

/**
 * As notas da conta com aquele número (e série, se ela disse). Só filtra a lista que a consulta do portal devolveu:
 * nota de outro documento nunca está nela, e a resposta para ela é a mesma de nota que não existe (D8).
 */
export function findContractorDeliveriesByQuery(
  deliveries: readonly ContractorDelivery[],
  query: Extract<ContractorWhatsAppQuery, { kind: 'access_key' | 'note' }>,
): readonly ContractorDelivery[] {
  const found =
    query.kind === 'access_key'
      ? deliveries.filter((delivery) => delivery.accessKey === query.accessKey)
      : deliveries.filter(
          (delivery) =>
            withoutLeadingZeros(delivery.number) === withoutLeadingZeros(query.number) &&
            (query.series === null ||
              withoutLeadingZeros(delivery.series) === withoutLeadingZeros(query.series)),
        )
  return found.slice(0, CONTRACTOR_WHATSAPP_NOTE_MATCH_LIMIT)
}

/** O dia civil em Brasília (`AAAA-MM-DD`). */
function civilDay(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: CONTRACTOR_WHATSAPP_TIME_ZONE,
    year: 'numeric',
  }).format(at)
}

const STAGE_ORDER: Readonly<Record<ContractorDeliveryStage, number>> = {
  delivered: 3,
  received: 2,
  returned: 4,
  separating: 1,
  transit: 0,
}

/**
 * "Minhas entregas de hoje": o que está a caminho agora, o que tem previsão para hoje e o que foi entregue hoje.
 * A caminho primeiro, pela previsão mais cedo; entregues por último. Nota parada sem previsão de hoje fica de fora:
 * ela não é entrega de hoje.
 */
export function selectContractorDeliveriesForToday(
  deliveries: readonly ContractorDelivery[],
  now: Date,
): readonly ContractorDelivery[] {
  const today = civilDay(now)
  const isToday = (iso: null | string) => iso !== null && civilDay(new Date(iso)) === today
  return deliveries
    .filter((delivery) => {
      const stage = toContractorDeliveryStage(delivery)
      if (stage === 'transit') return true
      if (stage === 'delivered') return isToday(delivery.deliveredAt)
      if (stage === 'returned') return false
      return isToday(delivery.estimatedArrivalAt)
    })
    .toSorted((left, right) => {
      const byStage =
        STAGE_ORDER[toContractorDeliveryStage(left)] - STAGE_ORDER[toContractorDeliveryStage(right)]
      if (byStage !== 0) return byStage
      return (left.estimatedArrivalAt ?? '9999').localeCompare(right.estimatedArrivalAt ?? '9999')
    })
}

/** "02/12 14:30" em Brasília; vazio sem data (a linha do modelo some). */
export function formatContractorWhatsAppDateTime(iso: null | string): string {
  if (iso === null) return ''
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const parts = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    month: '2-digit',
    timeZone: CONTRACTOR_WHATSAPP_TIME_ZONE,
  }).formatToParts(at)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? ''
  return `${part('day')}/${part('month')} ${part('hour')}:${part('minute')}`
}

/** "48213/1" — série vazia ou zero não aparece. */
export function formatContractorNoteNumber(delivery: ContractorDelivery): string {
  const series = withoutLeadingZeros(delivery.series.trim())
  return series === '' || series === '0' ? delivery.number : `${delivery.number}/${series}`
}

export type ContractorDeliveryReplyValues = {
  readonly entregueEm: string
  readonly numeroNota: string
  readonly previsao: string
  readonly situacao: string
}

/** As variáveis de uma nota: previsão só enquanto não entregou; "entregue em" só depois. */
export function toContractorDeliveryReplyValues(
  delivery: ContractorDelivery,
): ContractorDeliveryReplyValues {
  const stage = toContractorDeliveryStage(delivery)
  const finished = stage === 'delivered' || stage === 'returned'
  return {
    entregueEm: stage === 'delivered' ? formatContractorWhatsAppDateTime(delivery.deliveredAt) : '',
    numeroNota: formatContractorNoteNumber(delivery),
    previsao: finished ? '' : formatContractorWhatsAppDateTime(delivery.estimatedArrivalAt),
    situacao: CONTRACTOR_DELIVERY_STAGE_LABEL[stage],
  }
}

/** Uma linha da lista do dia: "• NF 48213/1 — A caminho — previsão 02/12 14:30". */
export function formatContractorDeliveryListLine(delivery: ContractorDelivery): string {
  const values = toContractorDeliveryReplyValues(delivery)
  const when =
    values.entregueEm !== ''
      ? ` — entregue ${values.entregueEm}`
      : values.previsao !== ''
        ? ` — previsão ${values.previsao}`
        : ''
  return `• NF ${values.numeroNota} — ${values.situacao}${when}`
}
