/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7/T6.8: o formato fechado das respostas de tempo — `strictObject` recusa o excedente em vez de
 * repassá-lo, então documento, id e placa nunca saem por descuido.
 */
import { z } from 'zod'

import { OCCURRENCE_STAGES } from '../application/contractor-delivery-timing.types.js'

const count = z.number().int().nonnegative()
const minutes = z.number().int().nonnegative()
const MAX_ROWS = 50

const timingSummaryShape = {
  contractorSentCount: count,
  openAverageAgeMinutes: minutes.nullable(),
  openCount: count,
  stages: z
    .array(
      z.strictObject({
        averageMinutes: minutes.nullable(),
        samples: count,
        stage: z.enum(OCCURRENCE_STAGES),
      }),
    )
    .length(OCCURRENCE_STAGES.length),
}

export const contractorOccurrenceStagesSchema = z.strictObject({
  overall: z.strictObject(timingSummaryShape),
  types: z
    .array(z.strictObject({ ...timingSummaryShape, hasCase: z.boolean(), typeName: z.string() }))
    .max(MAX_ROWS),
})

export const contractorRecipientDwellSchema = z.strictObject({
  recipientTotal: count,
  recordedTogether: count,
  rows: z
    .array(
      z.strictObject({
        averageMinutes: minutes,
        deliveries: count,
        label: z.string().nullable(),
        medianMinutes: minutes,
        overOneHour: count,
      }),
    )
    .max(MAX_ROWS),
})
