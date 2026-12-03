/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  OccurrenceStageKey,
  OccurrenceStageRow,
  OccurrenceStages,
  RecipientDwell,
} from '@/modules/shared/deliveryTiming.types'

type UnknownRecord = Record<string, unknown>

const STAGE_KEYS: readonly OccurrenceStageKey[] = ['firstResponse', 'decision', 'resolution']

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function count(record: UnknownRecord, key: string): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function rowsOf<TRow>(value: unknown, read: (row: UnknownRecord) => TRow | null): readonly TRow[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecord).flatMap((row) => {
    const parsed = read(row)
    return parsed === null ? [] : [parsed]
  })
}

function dataOf(payload: unknown): UnknownRecord {
  return isRecord(payload) && isRecord(payload.data) ? payload.data : {}
}

function readStage(row: UnknownRecord): OccurrenceStageRow | null {
  const stage = STAGE_KEYS.find((key) => key === row.stage)
  if (stage === undefined || typeof row.typeName !== 'string') return null

  return {
    averageMinutes: count(row, 'averageMinutes'),
    samples: count(row, 'samples'),
    stage,
    typeName: row.typeName,
  }
}

export function toOccurrenceStages(payload: unknown): OccurrenceStages {
  return { rows: rowsOf(dataOf(payload).rows, readStage) }
}

export function toRecipientDwell(payload: unknown): RecipientDwell {
  const data = dataOf(payload)

  return {
    recipientTotal: count(data, 'recipientTotal'),
    recordedTogether: count(data, 'recordedTogether'),
    rows: rowsOf(data.rows, (row) => ({
      averageMinutes: count(row, 'averageMinutes'),
      deliveries: count(row, 'deliveries'),
      label: typeof row.label === 'string' ? row.label : null,
      medianMinutes: count(row, 'medianMinutes'),
      overOneHour: count(row, 'overOneHour'),
    })),
  }
}
