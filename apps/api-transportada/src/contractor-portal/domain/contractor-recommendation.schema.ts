/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B1: o formato fechado da lista dos clientes atendidos. Campo que não está aqui não sai — `strictObject`
 * recusa o excedente em vez de repassá-lo; valor é texto decimal, nunca número; documento do cliente não existe aqui.
 */
import { z } from 'zod'

const count = z.number().int().nonnegative()

export const contractorServedRecipientsSchema = z.strictObject({
  inactiveDays: count,
  page: count,
  perPage: count,
  rows: z.array(
    z.strictObject({
      city: z.string().nullable(),
      daysSinceLastOrder: count,
      delivered: count,
      deliveredValue: z.string().regex(/^-?\d+\.\d{2}$/u),
      isInactive: z.boolean(),
      label: z.string().nullable(),
      lastDeliveredAt: z.iso.datetime().nullable(),
      lastOrderAt: z.iso.datetime(),
      pin: z.strictObject({ latitude: z.number(), longitude: z.number() }).nullable(),
    }),
  ),
  total: count,
})
