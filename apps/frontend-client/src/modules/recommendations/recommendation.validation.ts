/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  CoverageCity,
  PortalFeatures,
  ServedRecipient,
  ServedRecipients,
} from '@/modules/shared/recommendation.types'

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function dataOf(payload: unknown): UnknownRecord {
  return isRecord(payload) && isRecord(payload.data) ? payload.data : {}
}

function count(record: UnknownRecord, key: string): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function nullableText(record: UnknownRecord, key: string): string | null {
  const value = record[key]
  return typeof value === 'string' ? value : null
}

function readPin(value: unknown): ServedRecipient['pin'] {
  if (!isRecord(value)) return null
  const { latitude, longitude } = value
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null

  return { latitude, longitude }
}

function readRecipient(row: UnknownRecord): ServedRecipient {
  return {
    city: nullableText(row, 'city'),
    daysSinceLastOrder: count(row, 'daysSinceLastOrder'),
    delivered: count(row, 'delivered'),
    deliveredValue: nullableText(row, 'deliveredValue') ?? '0.00',
    isInactive: row.isInactive === true,
    label: nullableText(row, 'label'),
    lastDeliveredAt: nullableText(row, 'lastDeliveredAt'),
    lastOrderAt: nullableText(row, 'lastOrderAt') ?? '',
    pin: readPin(row.pin),
  }
}

export function toPortalFeatures(payload: unknown): PortalFeatures {
  const data = dataOf(payload)

  return {
    assistantEnabled: data.assistantEnabled === true,
    coverageCitiesEnabled: data.coverageCitiesEnabled === true,
    inactiveRecipientDays: count(data, 'inactiveRecipientDays'),
    pickupsEnabled: data.pickupsEnabled === true,
    recommendationsEnabled: data.recommendationsEnabled === true,
  }
}

export function toServedRecipients(payload: unknown): ServedRecipients {
  const data = dataOf(payload)

  return {
    inactiveDays: count(data, 'inactiveDays'),
    page: count(data, 'page'),
    perPage: count(data, 'perPage'),
    rows: Array.isArray(data.rows) ? data.rows.filter(isRecord).map(readRecipient) : [],
    total: count(data, 'total'),
  }
}

/** Só os quatro campos da API entram; qualquer outro que apareça é descartado aqui. */
export function toCoverageCities(payload: unknown): readonly CoverageCity[] {
  const { cities } = dataOf(payload)
  if (!Array.isArray(cities)) return []

  return cities.filter(isRecord).flatMap((row): CoverageCity[] => {
    const city = nullableText(row, 'city')
    const cityCode = nullableText(row, 'cityCode')
    const state = nullableText(row, 'state')
    if (city === null || cityCode === null || state === null) return []
    if (row.frequency !== 'weekly' && row.frequency !== 'monthly') return []

    return [{ city, cityCode, frequency: row.frequency, state }]
  })
}
