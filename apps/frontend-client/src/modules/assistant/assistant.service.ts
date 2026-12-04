/* Copyright (c) 2026 Ada Technology. MIT License. */
import { returnReasonLabel } from '@/modules/shared/returnReason.service'
import type { PortalTarget } from '@/components/PortalHeader.component'
import { formatDuration, formatMoney } from '@/modules/shared/reportFormat.service'

import locale from './assistant.locale.json'
import type {
  AssistantCard,
  AssistantPeriod,
  AssistantSuggestionId,
  MyAssistantQuestion,
} from './assistant.types'

export const SUGGESTION_LABEL: Readonly<Record<AssistantSuggestionId, string>> = locale.suggestions

export function fillTemplate(
  template: string,
  values: Readonly<Record<string, number | string>>,
): string {
  return template.replace(/\{(\w+)\}/gu, (_, key: string) => String(values[key] ?? ''))
}

/** Resposta escrita pela equipe e ainda não aberta pelo cliente: é o que acende a bolinha. */
export function isUnreadAnswer(question: MyAssistantQuestion): boolean {
  return (
    question.status === 'answered' && question.answer !== null && question.answerReadAt === null
  )
}

export function countUnreadAnswers(questions: readonly MyAssistantQuestion[]): number {
  return questions.filter(isUnreadAnswer).length
}

function formatDay(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/** `until` é exclusivo: o último dia mostrado é o anterior. */
export function formatCardPeriod(period: AssistantPeriod): string {
  const until = new Date(period.until)
  const lastDay = Number.isNaN(until.getTime())
    ? period.until
    : new Date(until.getTime() - 24 * 60 * 60 * 1000).toISOString()

  return fillTemplate(locale.cards.period, {
    from: formatDay(period.from),
    until: formatDay(lastDay),
  })
}

export function formatCardDay(value: string): string {
  return formatDay(value)
}

/** Para onde o botão do cartão leva; `null` quando o cartão não tem destino (nota não encontrada). */
export function cardTarget(card: AssistantCard): PortalTarget | null {
  switch (card.type) {
    case 'delivery':
    case 'note_proofs':
    case 'note_occurrences':
      return { accessKey: card.accessKey, tab: 'deliveries' }
    case 'see_all':
      return {
        ...(card.search === null ? {} : { search: card.search }),
        status: card.status,
        tab: 'deliveries',
      }
    case 'open_occurrences':
      return { tab: 'occurrences' }
    case 'returns':
      return { status: 'returned', tab: 'deliveries' }
    case 'period_summary':
      return { tab: 'summary' }
    case 'note_not_found':
    case 'city_delivery_time':
      return null
  }
}

export function cardActionLabel(card: AssistantCard): string | null {
  switch (card.type) {
    case 'delivery':
    case 'note_proofs':
    case 'note_occurrences':
      return locale.cards.openNote
    case 'see_all':
      return card.status === 'late' ? locale.cards.seeAllLate : locale.cards.seeAllTransit
    case 'open_occurrences':
      return locale.cards.openOccurrencesPage
    case 'returns':
      return locale.cards.openReturns
    case 'period_summary':
      return locale.cards.openSummary
    case 'note_not_found':
    case 'city_delivery_time':
      return null
  }
}

export function noteTitle(card: { number: string; series: string }): string {
  return fillTemplate(locale.cards.note, { number: card.number, series: card.series })
}

/** As linhas de detalhe do cartão, já em texto; o título e o botão ficam com o componente. */
export function cardLines(card: AssistantCard): readonly string[] {
  const text = locale.cards
  switch (card.type) {
    case 'delivery':
      return [
        locale.stages[card.stage as keyof typeof locale.stages] ?? card.stage,
        ...(card.deliveredAt === null
          ? []
          : [fillTemplate(text.deliveredAt, { date: formatDay(card.deliveredAt) })]),
        ...(card.estimatedArrivalAt === null || card.deliveredAt !== null
          ? []
          : [fillTemplate(text.estimatedAt, { date: formatDay(card.estimatedArrivalAt) })]),
      ]
    case 'note_proofs':
      return [card.proofs === 0 ? text.noProofs : fillTemplate(text.proofs, { count: card.proofs })]
    case 'note_occurrences':
      return card.occurrences.length === 0
        ? [text.noOccurrences]
        : card.occurrences.map(
            (row) =>
              `${row.typeName} (${row.decided ? text.occurrenceDecided : text.occurrenceOpen})`,
          )
    case 'open_occurrences':
      return [
        formatCardPeriod(card.period),
        fillTemplate(text.openOccurrences, { open: card.open }),
        ...card.byType.map((row) =>
          fillTemplate(text.byType, {
            resolved: row.resolved,
            total: row.total,
            typeName: row.typeName,
          }),
        ),
      ]
    case 'period_summary':
      return summaryLines(card)
    case 'returns':
      return [
        formatCardPeriod(card.period),
        fillTemplate(text.returned, { returned: card.returned }),
        ...card.reasons.map((row) =>
          fillTemplate(text.returnReason, {
            count: row.count,
            reason: row.reason === null ? text.noReason : returnReasonLabel(row.reason),
          }),
        ),
      ]
    case 'city_delivery_time':
      return [
        formatCardPeriod(card.period),
        fillTemplate(text.cityDelivered, { delivered: card.delivered }),
        fillTemplate(text.cityIssuedToDelivered, {
          duration: formatDuration(card.issuedToDeliveredHours),
        }),
        fillTemplate(text.cityLoadedToDelivered, {
          duration: formatDuration(card.loadedToDeliveredHours),
        }),
      ]
    case 'see_all':
    case 'note_not_found':
      return []
  }
}

function summaryLines(card: Extract<AssistantCard, { type: 'period_summary' }>): readonly string[] {
  const text = locale.cards
  const counts = {
    delivered: card.delivered,
    inTransit: card.inTransit,
    late: card.late,
    onTime: card.onTime,
    returned: card.returned,
    total: card.total,
    waiting: card.waiting,
    withEstimate: card.withEstimate,
  }
  return [
    formatCardPeriod(card.period),
    fillTemplate(text.summaryTotal, counts),
    fillTemplate(text.summaryDelivered, counts),
    fillTemplate(text.summaryTransit, counts),
    fillTemplate(text.summaryWaiting, counts),
    fillTemplate(text.summaryLate, counts),
    fillTemplate(text.summaryReturned, counts),
    ...(card.withEstimate === 0 ? [] : [fillTemplate(text.summaryOnTime, counts)]),
    fillTemplate(text.summaryValue, { value: formatMoney(card.value.total) }),
  ]
}

export function cardTitle(card: AssistantCard): string {
  switch (card.type) {
    case 'delivery':
    case 'note_proofs':
    case 'note_occurrences':
      return noteTitle(card)
    case 'city_delivery_time':
      return fillTemplate(locale.cards.cityTitle, { city: card.city, state: card.state })
    case 'note_not_found':
      return locale.cards.notFound
    case 'see_all':
    case 'open_occurrences':
    case 'period_summary':
    case 'returns':
      return ''
  }
}
