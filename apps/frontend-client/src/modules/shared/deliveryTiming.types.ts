/* Copyright (c) 2026 Ada Technology. MIT License. */

/** Spec 354 T6.7/T6.8: espelho de `occurrence-stages` e `recipient-dwell`; tempos em minutos inteiros. */
export type OccurrenceStageKey = 'decision' | 'deliveredToDriver' | 'firstResponse' | 'resolution'

export type OccurrenceStageTiming = Readonly<{
  averageMinutes: number | null
  samples: number
  stage: OccurrenceStageKey
}>

export type OccurrenceTimingSummary = Readonly<{
  openAverageAgeMinutes: number | null
  /** Quantas ocorrências foram enviadas à contratante; zero = o tipo não passa por ela. */
  contractorSentCount: number
  openCount: number
  stages: readonly OccurrenceStageTiming[]
}>

export type OccurrenceTypeTiming = OccurrenceTimingSummary &
  Readonly<{ hasCase: boolean; typeName: string }>

export type OccurrenceStages = Readonly<{
  overall: OccurrenceTimingSummary
  types: readonly OccurrenceTypeTiming[]
}>

export type RecipientDwellRow = Readonly<{
  averageMinutes: number
  deliveries: number
  label: string | null
  medianMinutes: number
  overOneHour: number
}>

export type RecipientDwell = Readonly<{
  recipientTotal: number
  recordedTogether: number
  rows: readonly RecipientDwellRow[]
}>
