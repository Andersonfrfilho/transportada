/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 C1: o formato fechado da resposta dos recortes. Campo que não está aqui não sai — `strictObject` recusa
 * o excedente em vez de repassá-lo, e valor é sempre texto decimal de duas casas, nunca número.
 */
import { z } from 'zod'

const decimal = z.string().regex(/^-?\d+\.\d{2}$/u)
const count = z.number().int().nonnegative()
const nullableText = z.string().nullable()
const percent = z.number().nullable()
const hours = z.number().nullable()
const periodSchema = z.strictObject({ from: z.iso.datetime(), until: z.iso.datetime() })

function list<TRow extends z.ZodType>(row: TRow) {
  return z.strictObject({ others: row.nullable(), rows: z.array(row).max(50) })
}

const onTimeRow = z.strictObject({
  delivered: count,
  label: nullableText,
  onTime: count,
  onTimePercent: percent,
  withEstimate: count,
})

const valueSeries = z.strictObject({
  previousTotal: decimal,
  rows: z.array(z.strictObject({ bucket: z.string(), previousValue: decimal, value: decimal })),
  total: decimal,
  variationPercent: percent,
})

export const contractorDeliveryBreakdownsSchema = z.strictObject({
  deliveryHoursByCity: list(
    z.strictObject({
      arrivedToDeliveredHours: hours,
      arrivedToDeliveredSamples: count,
      delivered: count,
      issuedToDeliveredHours: hours,
      issuedToDeliveredSamples: count,
      label: nullableText,
      loadedToArrivedHours: hours,
      loadedToArrivedSamples: count,
      loadedToDeliveredHours: hours,
      loadedToDeliveredSamples: count,
    }),
  ),
  onTimeByCity: list(onTimeRow),
  onTimeByRecipient: list(onTimeRow),
  period: periodSchema,
  previousPeriod: periodSchema,
  returnsByReason: list(z.strictObject({ count, reason: nullableText, value: decimal })),
  returnsByRecipient: list(z.strictObject({ count, label: nullableText, value: decimal })),
  stoppedRecipients: z.strictObject({
    inactiveDays: count,
    rows: z
      .array(
        z.strictObject({
          daysSinceLastOrder: count,
          label: nullableText,
          lastOrderAt: z.iso.datetime(),
          orders: count,
        }),
      )
      .max(50),
    total: count,
  }),
  topRecipients: z
    .array(z.strictObject({ delivered: count, label: nullableText, value: decimal }))
    .max(10),
  valueByMonth: valueSeries,
  valueByWeek: valueSeries,
})
