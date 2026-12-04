/* Copyright (c) 2026 Ada Technology. MIT License. */

/** Spec 354: espelho do que `GET /client/me/delivery-breakdowns` devolve; valores são texto decimal. */
export type BreakdownList<TRow> = Readonly<{ others: TRow | null; rows: readonly TRow[] }>

export type OnTimeRow = Readonly<{
  delivered: number
  label: string | null
  onTime: number
  onTimePercent: number | null
  withEstimate: number
}>

export type ReturnReasonRow = Readonly<{ count: number; reason: string | null; value: string }>

export type ReturnRecipientRow = Readonly<{ count: number; label: string | null; value: string }>

export type ValueSeriesRow = Readonly<{ bucket: string; previousValue: string; value: string }>

export type ValueSeries = Readonly<{
  previousTotal: string
  rows: readonly ValueSeriesRow[]
  total: string
  variationPercent: number | null
}>

export type TopRecipientRow = Readonly<{ delivered: number; label: string | null; value: string }>

export type StoppedRecipientRow = Readonly<{
  daysSinceLastOrder: number
  label: string | null
  lastOrderAt: string
  orders: number
}>

export type DeliveryHoursRow = Readonly<{
  arrivedToDeliveredHours: number | null
  delivered: number
  issuedToDeliveredHours: number | null
  label: string | null
  loadedToArrivedHours: number | null
  loadedToDeliveredHours: number | null
}>

export type DeliveryBreakdowns = Readonly<{
  deliveryHoursByCity: BreakdownList<DeliveryHoursRow>
  onTimeByCity: BreakdownList<OnTimeRow>
  onTimeByRecipient: BreakdownList<OnTimeRow>
  returnsByReason: BreakdownList<ReturnReasonRow>
  returnsByRecipient: BreakdownList<ReturnRecipientRow>
  stoppedRecipients: Readonly<{
    inactiveDays: number
    rows: readonly StoppedRecipientRow[]
    total: number
  }>
  topRecipients: readonly TopRecipientRow[]
  valueByMonth: ValueSeries
  valueByWeek: ValueSeries
}>
