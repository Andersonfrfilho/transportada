/* Copyright (c) 2026 Ada Technology. MIT License. */
import { cleanName } from '@/modules/shared/reportFormat.service'
import type {
  OccurrenceStageKey,
  OccurrenceStages,
  OccurrenceStageTiming,
  OccurrenceTimingSummary,
  OccurrenceTypeTiming,
  RecipientDwell,
} from '@/modules/shared/deliveryTiming.types'

type UnknownRecord = Record<string, unknown>

const STAGE_KEYS: readonly OccurrenceStageKey[] = [
  'firstResponse',
  'deliveredToDriver',
  'decision',
  'resolution',
]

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

function readStageTiming(
  stage: OccurrenceStageKey,
  rows: readonly UnknownRecord[],
): OccurrenceStageTiming {
  const row = rows.find((candidate) => candidate.stage === stage)
  const samples = row === undefined ? 0 : count(row, 'samples')

  return {
    averageMinutes:
      row !== undefined && samples > 0 && typeof row.averageMinutes === 'number'
        ? row.averageMinutes
        : null,
    samples,
    stage,
  }
}

function readSummary(row: UnknownRecord): OccurrenceTimingSummary {
  const stageRows = Array.isArray(row.stages) ? row.stages.filter(isRecord) : []

  return {
    openAverageAgeMinutes:
      typeof row.openAverageAgeMinutes === 'number' ? row.openAverageAgeMinutes : null,
    contractorSentCount: count(row, 'contractorSentCount'),
    openCount: count(row, 'openCount'),
    stages: STAGE_KEYS.map((stage) => readStageTiming(stage, stageRows)),
  }
}

function readType(row: UnknownRecord): OccurrenceTypeTiming | null {
  if (typeof row.typeName !== 'string') return null

  return { ...readSummary(row), hasCase: row.hasCase === true, typeName: row.typeName }
}

export function toOccurrenceStages(payload: unknown): OccurrenceStages {
  const data = dataOf(payload)

  return {
    overall: readSummary(isRecord(data.overall) ? data.overall : {}),
    types: rowsOf(data.types, readType),
  }
}

export function toRecipientDwell(payload: unknown): RecipientDwell {
  const data = dataOf(payload)

  return {
    recipientTotal: count(data, 'recipientTotal'),
    recordedTogether: count(data, 'recordedTogether'),
    rows: rowsOf(data.rows, (row) => ({
      averageMinutes: count(row, 'averageMinutes'),
      deliveries: count(row, 'deliveries'),
      label: typeof row.label === 'string' ? cleanName(row.label) : null,
      medianMinutes: count(row, 'medianMinutes'),
      overOneHour: count(row, 'overOneHour'),
    })),
  }
}
