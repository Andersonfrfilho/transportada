/* Copyright (c) 2026 Ada Technology. MIT License. */

/** Spec 354 T6.7/T6.8: espelho de `occurrence-stages` e `recipient-dwell`; tempos em minutos inteiros. */
export type OccurrenceStageKey = 'decision' | 'firstResponse' | 'resolution'

export type OccurrenceStageRow = Readonly<{
  averageMinutes: number
  samples: number
  stage: OccurrenceStageKey
  typeName: string
}>

export type OccurrenceStages = Readonly<{ rows: readonly OccurrenceStageRow[] }>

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
