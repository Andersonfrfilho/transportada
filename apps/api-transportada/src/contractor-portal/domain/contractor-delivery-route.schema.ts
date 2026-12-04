/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B4: o formato fechado da rota. Sem posição real, sem id de parada nem de viagem, sem placa:
 * `strictObject` recusa o excedente em vez de repassá-lo.
 */
import { z } from 'zod'

import { CONTRACTOR_VEHICLE_CATEGORIES } from './contractor-vehicle-category.policy.js'

const coordinate = z.string().regex(/^-?\d+(\.\d+)?$/u)

const routeStopSchema = z.strictObject({
  accessKeys: z.array(z.string()).min(1),
  isNext: z.boolean(),
  latitude: coordinate,
  longitude: coordinate,
  order: z.number().int().min(1),
  state: z.enum(['delivered', 'open', 'returned']),
})

export const contractorDeliveryRoutesSchema = z.array(
  z.strictObject({
    stops: z.array(routeStopSchema).min(1),
    vehicleCategory: z.enum(CONTRACTOR_VEHICLE_CATEGORIES),
  }),
)
