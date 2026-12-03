/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B2-SEG: o formato fechado da resposta de cobertura. `strictObject` recusa qualquer campo a mais (nome,
 * documento, quantidade, valor, endereço) em vez de repassá-lo; a frequência é uma faixa, nunca um número.
 */
import { z } from 'zod'

import { CONTRACTOR_COVERAGE_FREQUENCY } from './contractor-recommendation.policy.js'

export const contractorCoverageCitiesSchema = z.strictObject({
  cities: z.array(
    z.strictObject({
      city: z.string().min(1),
      cityCode: z.string().regex(/^\d{7}$/u),
      frequency: z.enum([
        CONTRACTOR_COVERAGE_FREQUENCY.weekly,
        CONTRACTOR_COVERAGE_FREQUENCY.monthly,
      ]),
      state: z.string().length(2),
    }),
  ),
})
