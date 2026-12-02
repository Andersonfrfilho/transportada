/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

import { TRIP_DELIVERY_PROOF_CARGO_LIMIT } from '../domain/delivery-event.constant.js'
import { DELIVERY_PROOF_FIELD_MODES } from '../domain/delivery-proof-settings.policy.js'
import { buildTaxIdSchema } from '../../shared/tax-id.schema.js'
import { TAX_ID_PATTERN } from '../../shared/tax-id.service.js'

const fieldMode = z.enum(DELIVERY_PROOF_FIELD_MODES)

export const DELIVERY_PROOF_MINIMUM_ABOVE_LIMIT_CODE = 'DELIVERY_PROOF_MINIMUM_ABOVE_LIMIT'

/** Spec 220 RF08: o mínimo nunca passa o teto de fotos da mercadoria por entrega (spec 184 D3). */
const cargoMinimumCount = z
  .number()
  .int()
  .min(1)
  .max(TRIP_DELIVERY_PROOF_CARGO_LIMIT, { message: DELIVERY_PROOF_MINIMUM_ABOVE_LIMIT_CODE })

/**
 * Spec 193 D6: `receivedBy` é opcional — ausente preserva o gravado (o painel anterior ao campo).
 * Spec 220 RF02: `cargo` e `cargoMinimumCount` seguem o mesmo precedente.
 */
export const deliveryProofSettingsSchema = z
  .object({
    cargo: fieldMode.optional(),
    cargoMinimumCount: cargoMinimumCount.optional(),
    photo: fieldMode,
    receivedBy: fieldMode.optional(),
    receiverDocument: fieldMode,
    receiverName: fieldMode,
    signature: fieldMode,
  })
  .strict()

/** O corpo do `PUT` de exceções é o conjunto inteiro — o que não veio sai. */
export const deliveryProofOverridesSchema = z
  .object({
    overrides: z
      .array(
        deliveryProofSettingsSchema.extend({ taxId: buildTaxIdSchema(TAX_ID_PATTERN) }).strict(),
      )
      .max(200),
  })
  .strict()

/**
 * Spec 218 RF-C1/RF-C4: o par irmão, por contratante — mesma forma, `contractorId` (referência a
 * `contractors`) no lugar do CNPJ livre.
 */
export const deliveryProofContractorOverridesSchema = z
  .object({
    overrides: z
      .array(deliveryProofSettingsSchema.extend({ contractorId: z.uuid() }).strict())
      .max(200),
  })
  .strict()

/** ADR-0070 §7, spec 159 RF7: as faixas do painel — fora delas é `400 invalidRequest`. */
export const deliveryProofPunctualitySettingsSchema = z
  .object({
    proofWindowMinutes: z.number().int().min(5).max(1440),
    proofRadiusMeters: z.number().int().min(50).max(5000),
    latePenaltyPoints: z.number().int().min(0).max(100),
    missingPenaltyPoints: z.number().int().min(0).max(100),
    missingAfterHours: z.number().int().min(1).max(168),
    appDeliveryBonusPoints: z.number().int().min(0).max(20),
    orderedFlowBonusPoints: z.number().int().min(0).max(20),
    punctualPhotoBonusPoints: z.number().int().min(0).max(20),
    whatsappPunctualPhotoBonusPoints: z.number().int().min(0).max(20),
  })
  .strict()

/**
 * O corpo do `PUT` da configuração geral: os quatro modos + os cinco parâmetros da nota do
 * motorista (ADR-0070). A exceção por CNPJ continua com `deliveryProofSettingsSchema` sozinho.
 *
 * Spec 159 T11 (item 6): os cinco parâmetros são opcionais — o que não veio mantém o valor gravado
 * (ou o padrão, sem linha). Obrigatórios, o painel antigo em cache levava `400` ao salvar os modos.
 *
 * ADR-0069 §6: o interruptor da leitura do canhoto é da configuração geral, nunca da exceção, e é
 * opcional — ausente é "não mexe".
 */
export const companyDeliveryProofSettingsSchema = z
  .object({
    ...deliveryProofSettingsSchema.shape,
    ...deliveryProofPunctualitySettingsSchema.partial().shape,
    canhotoOcrEnabled: z.boolean().optional(),
  })
  .strict()

export type DeliveryProofSettingsBody = z.infer<typeof deliveryProofSettingsSchema>
export type DeliveryProofOverridesBody = z.infer<typeof deliveryProofOverridesSchema>
export type DeliveryProofContractorOverridesBody = z.infer<
  typeof deliveryProofContractorOverridesSchema
>
export type CompanyDeliveryProofSettingsBody = z.infer<typeof companyDeliveryProofSettingsSchema>
