/* Copyright (c) 2026 Ada Technology. MIT License. */
import { cleanName } from '@/modules/shared/reportFormat.service'
import type {
  BreakdownList,
  DeliveryBreakdowns,
  ValueSeries,
} from '@/modules/shared/deliveryBreakdowns.types'

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(record: UnknownRecord, key: string): string {
  const value = record[key]
  return typeof value === 'string' ? value : ''
}

function nullableText(record: UnknownRecord, key: string): string | null {
  const value = record[key]
  return typeof value === 'string' ? cleanName(value) : null
}

function count(record: UnknownRecord, key: string): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function nullableNumber(record: UnknownRecord, key: string): number | null {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function money(record: UnknownRecord, key: string): string {
  return text(record, key) === '' ? '0' : text(record, key)
}

function rowsOf<TRow>(value: unknown, read: (row: UnknownRecord) => TRow): readonly TRow[] {
  return Array.isArray(value) ? value.filter(isRecord).map(read) : []
}

function listOf<TRow>(value: unknown, read: (row: UnknownRecord) => TRow): BreakdownList<TRow> {
  const record = isRecord(value) ? value : {}

  return {
    others: isRecord(record.others) ? read(record.others) : null,
    rows: rowsOf(record.rows, read),
  }
}

function seriesOf(value: unknown): ValueSeries {
  const record = isRecord(value) ? value : {}

  return {
    previousTotal: money(record, 'previousTotal'),
    rows: rowsOf(record.rows, (row) => ({
      bucket: text(row, 'bucket'),
      previousValue: money(row, 'previousValue'),
      value: money(row, 'value'),
    })),
    total: money(record, 'total'),
    variationPercent: nullableNumber(record, 'variationPercent'),
  }
}

function readOnTime(row: UnknownRecord) {
  return {
    delivered: count(row, 'delivered'),
    label: nullableText(row, 'label'),
    onTime: count(row, 'onTime'),
    onTimePercent: nullableNumber(row, 'onTimePercent'),
    withEstimate: count(row, 'withEstimate'),
  }
}

export function toDeliveryBreakdowns(payload: unknown): DeliveryBreakdowns {
  const data = isRecord(payload) && isRecord(payload.data) ? payload.data : {}
  const stopped = isRecord(data.stoppedRecipients) ? data.stoppedRecipients : {}

  return {
    deliveryHoursByCity: listOf(data.deliveryHoursByCity, (row) => ({
      arrivedToDeliveredHours: nullableNumber(row, 'arrivedToDeliveredHours'),
      delivered: count(row, 'delivered'),
      issuedToDeliveredHours: nullableNumber(row, 'issuedToDeliveredHours'),
      label: nullableText(row, 'label'),
      loadedToArrivedHours: nullableNumber(row, 'loadedToArrivedHours'),
      loadedToDeliveredHours: nullableNumber(row, 'loadedToDeliveredHours'),
    })),
    onTimeByCity: listOf(data.onTimeByCity, readOnTime),
    onTimeByRecipient: listOf(data.onTimeByRecipient, readOnTime),
    returnsByReason: listOf(data.returnsByReason, (row) => ({
      count: count(row, 'count'),
      reason: nullableText(row, 'reason'),
      value: money(row, 'value'),
    })),
    returnsByRecipient: listOf(data.returnsByRecipient, (row) => ({
      count: count(row, 'count'),
      label: nullableText(row, 'label'),
      value: money(row, 'value'),
    })),
    stoppedRecipients: {
      inactiveDays: count(stopped, 'inactiveDays'),
      rows: rowsOf(stopped.rows, (row) => ({
        daysSinceLastOrder: count(row, 'daysSinceLastOrder'),
        label: nullableText(row, 'label'),
        lastOrderAt: text(row, 'lastOrderAt'),
        orders: count(row, 'orders'),
      })),
      total: count(stopped, 'total'),
    },
    topRecipients: rowsOf(data.topRecipients, (row) => ({
      delivered: count(row, 'delivered'),
      label: nullableText(row, 'label'),
      value: money(row, 'value'),
    })),
    valueByMonth: seriesOf(data.valueByMonth),
    valueByWeek: seriesOf(data.valueByWeek),
  }
}
