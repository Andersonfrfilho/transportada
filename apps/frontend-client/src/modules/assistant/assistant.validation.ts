/* Copyright (c) 2026 Ada Technology. MIT License. */
import { ASSISTANT_SUGGESTION_IDS } from './assistant.types'
import type {
  AssistantCard,
  AssistantPeriod,
  AssistantReply,
  AssistantSuggestionId,
  MyAssistantQuestion,
} from './assistant.types'

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(record: UnknownRecord, key: string): string | null {
  const value = record[key]
  return typeof value === 'string' ? value : null
}

function count(record: UnknownRecord, key: string): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function nullableNumber(record: UnknownRecord, key: string): number | null {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readList(value: unknown): readonly UnknownRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

function readPeriod(value: unknown): AssistantPeriod | null {
  if (!isRecord(value)) return null
  const from = text(value, 'from')
  const until = text(value, 'until')
  return from === null || until === null ? null : { from, until }
}

function readSuggestions(value: unknown): readonly AssistantSuggestionId[] {
  if (!Array.isArray(value)) return []
  return ASSISTANT_SUGGESTION_IDS.filter((id) => value.includes(id))
}

type NoteFields = { accessKey: string; number: string; series: string }

function readNote(record: UnknownRecord): NoteFields | null {
  const accessKey = text(record, 'accessKey')
  const number = text(record, 'number')
  const series = text(record, 'series')
  return accessKey === null || number === null || series === null
    ? null
    : { accessKey, number, series }
}

function readNoteCard(record: UnknownRecord, type: string): AssistantCard | null {
  const note = readNote(record)
  if (note === null) return null
  if (type === 'delivery') {
    return {
      ...note,
      deliveredAt: text(record, 'deliveredAt'),
      estimatedArrivalAt: text(record, 'estimatedArrivalAt'),
      stage: text(record, 'stage') ?? '',
      type,
    }
  }
  if (type === 'note_proofs') {
    return {
      ...note,
      hasThumbnail: record.hasThumbnail === true,
      proofs: count(record, 'proofs'),
      type,
    }
  }
  return {
    ...note,
    occurrences: readList(record.occurrences).map((row) => ({
      decided: row.decided === true,
      openedAt: text(row, 'openedAt') ?? '',
      typeName: text(row, 'typeName') ?? '',
    })),
    type: 'note_occurrences',
  }
}

function readPeriodCard(record: UnknownRecord, type: string): AssistantCard | null {
  const period = readPeriod(record.period)
  if (period === null) return null
  if (type === 'open_occurrences') {
    return {
      byType: readList(record.byType).map((row) => ({
        resolved: count(row, 'resolved'),
        total: count(row, 'total'),
        typeName: text(row, 'typeName') ?? '',
      })),
      open: count(record, 'open'),
      period,
      type,
    }
  }
  if (type === 'returns') {
    return {
      period,
      reasons: readList(record.reasons).map((row) => ({
        count: count(row, 'count'),
        reason: text(row, 'reason'),
      })),
      returned: count(record, 'returned'),
      type,
    }
  }
  if (type === 'city_delivery_time') {
    return {
      city: text(record, 'city') ?? '',
      delivered: count(record, 'delivered'),
      issuedToDeliveredHours: nullableNumber(record, 'issuedToDeliveredHours'),
      loadedToDeliveredHours: nullableNumber(record, 'loadedToDeliveredHours'),
      period,
      state: text(record, 'state') ?? '',
      type,
    }
  }
  const value = isRecord(record.value) ? record.value : {}
  return {
    delivered: count(record, 'delivered'),
    inTransit: count(record, 'inTransit'),
    late: count(record, 'late'),
    onTime: count(record, 'onTime'),
    period,
    returned: count(record, 'returned'),
    total: count(record, 'total'),
    type: 'period_summary',
    value: {
      delivered: text(value, 'delivered') ?? '0',
      inTransit: text(value, 'inTransit') ?? '0',
      total: text(value, 'total') ?? '0',
    },
    waiting: count(record, 'waiting'),
    withEstimate: count(record, 'withEstimate'),
  }
}

/** Cartão de tipo desconhecido ou malformado some: tela que quebra por um cartão novo da API é pior que sem ele. */
export function toAssistantCard(value: unknown): AssistantCard | null {
  if (!isRecord(value)) return null
  const type = text(value, 'type')
  if (type === 'note_not_found') return { type }
  if (type === 'see_all') {
    const status = value.status === 'late' || value.status === 'transit' ? value.status : null
    return status === null ? null : { search: text(value, 'search'), status, type }
  }
  if (type === 'delivery' || type === 'note_proofs' || type === 'note_occurrences') {
    return readNoteCard(value, type)
  }
  if (
    type === 'open_occurrences' ||
    type === 'returns' ||
    type === 'city_delivery_time' ||
    type === 'period_summary'
  ) {
    return readPeriodCard(value, type)
  }
  return null
}

function dataOf(payload: unknown): UnknownRecord {
  return isRecord(payload) && isRecord(payload.data) ? payload.data : {}
}

export function toAssistantReply(payload: unknown): AssistantReply | null {
  const data = dataOf(payload)
  const suggestions = readSuggestions(data.suggestions)
  if (data.outcome === 'unanswered') {
    const questionId = text(data, 'questionId')
    return questionId === null ? null : { outcome: 'unanswered', questionId, suggestions }
  }
  if (data.outcome !== 'answered') return null
  const cards = Array.isArray(data.cards)
    ? data.cards.flatMap((card: unknown) => toAssistantCard(card) ?? [])
    : []

  return { cards, intent: text(data, 'intent') ?? '', outcome: 'answered', suggestions }
}

export function toMyAssistantQuestions(payload: unknown): readonly MyAssistantQuestion[] {
  const data = isRecord(payload) ? payload.data : undefined
  return readList(data).flatMap((row): MyAssistantQuestion[] => {
    const id = text(row, 'id')
    const askedAt = text(row, 'askedAt')
    const body = text(row, 'text')
    if (id === null || askedAt === null || body === null) return []
    const status = row.status === 'answered' || row.status === 'closed' ? row.status : 'pending'

    return [
      {
        answer: text(row, 'answer'),
        answerReadAt: text(row, 'answerReadAt'),
        answeredAt: text(row, 'answeredAt'),
        askedAt,
        id,
        status,
        text: body,
      },
    ]
  })
}
