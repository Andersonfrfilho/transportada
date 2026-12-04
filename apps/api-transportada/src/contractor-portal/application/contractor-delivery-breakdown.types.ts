/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 C1: o que a rota de recortes devolve. Valores são texto decimal (`numeric`), nunca número; `label: null`
 * é "sem informação" (o portal escreve o texto); documento de cliente (CNPJ) nunca sai, só o nome; a linha "Outros" vem à parte, somando o que passou do limite.
 */

export type ContractorBreakdownList<TRow> = {
  readonly others: TRow | null
  readonly rows: readonly TRow[]
}

export type ContractorOnTimeRow = {
  readonly delivered: number
  readonly label: string | null
  readonly onTime: number
  readonly onTimePercent: number | null
  readonly withEstimate: number
}

export type ContractorReturnReasonRow = {
  readonly count: number
  readonly reason: string | null
  readonly value: string
}

export type ContractorReturnRecipientRow = {
  readonly count: number
  readonly label: string | null
  readonly value: string
}

export type ContractorValueSeriesRow = {
  /** Início do bucket no fuso do Brasil: `AAAA-MM-DD` (segunda-feira) na semana, `AAAA-MM` no mês. */
  readonly bucket: string
  readonly previousValue: string
  readonly value: string
}

export type ContractorValueSeries = {
  readonly previousTotal: string
  readonly rows: readonly ContractorValueSeriesRow[]
  readonly total: string
  readonly variationPercent: number | null
}

export type ContractorTopRecipientRow = {
  readonly delivered: number
  readonly label: string | null
  readonly value: string
}

export type ContractorStoppedRecipientRow = {
  readonly daysSinceLastOrder: number
  readonly label: string | null
  readonly lastOrderAt: string
  readonly orders: number
}

export type ContractorStoppedRecipients = {
  readonly inactiveDays: number
  readonly rows: readonly ContractorStoppedRecipientRow[]
  readonly total: number
}

export type ContractorDeliveryHoursRow = {
  readonly arrivedToDeliveredHours: number | null
  readonly arrivedToDeliveredSamples: number
  readonly delivered: number
  readonly issuedToDeliveredHours: number | null
  readonly issuedToDeliveredSamples: number
  readonly label: string | null
  readonly loadedToArrivedHours: number | null
  readonly loadedToArrivedSamples: number
  readonly loadedToDeliveredHours: number | null
  readonly loadedToDeliveredSamples: number
}

export type ContractorDeliveryBreakdowns = {
  readonly deliveryHoursByCity: ContractorBreakdownList<ContractorDeliveryHoursRow>
  readonly onTimeByCity: ContractorBreakdownList<ContractorOnTimeRow>
  readonly onTimeByRecipient: ContractorBreakdownList<ContractorOnTimeRow>
  readonly period: { readonly from: string; readonly until: string }
  readonly previousPeriod: { readonly from: string; readonly until: string }
  readonly returnsByReason: ContractorBreakdownList<ContractorReturnReasonRow>
  readonly returnsByRecipient: ContractorBreakdownList<ContractorReturnRecipientRow>
  readonly stoppedRecipients: ContractorStoppedRecipients
  readonly topRecipients: readonly ContractorTopRecipientRow[]
  readonly valueByMonth: ContractorValueSeries
  readonly valueByWeek: ContractorValueSeries
}
