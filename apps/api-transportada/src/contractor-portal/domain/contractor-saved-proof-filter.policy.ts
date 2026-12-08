/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Filtros salvos do modal de PDF de comprovantes (por usuário). Guarda o que a tela precisa para reabrir o filtro
 * como o cliente deixou: texto como digitado, sem normalizar. Quem normaliza e confere o vínculo é o pedido de PDF.
 */
import { z } from 'zod'

import { ADVANCED_FIELD_TYPE } from './contractor-proof-advanced-filter.policy.js'
import type { AdvancedFilterField } from './contractor-proof-advanced-filter.policy.js'

export const SAVED_PROOF_FILTERS_VIEW_KEY = 'contractor-portal.proof-export-filters'
export const SAVED_PROOF_FILTERS_MAX = 20
const NAME_MAX = 60
const TEXT_MAX = 80

const OPERATORS = ['contains', 'eq', 'gt', 'gte', 'lt', 'lte', 'neq', 'notContains'] as const
const AMOUNT_OPERATORS = ['eq', 'gt', 'gte', 'lt', 'lte', 'neq'] as const
const CONNECTORS = ['and', 'or'] as const

const text = z.string().max(TEXT_MAX)

const draftCondition = z
  .object({
    field: z.enum(
      Object.keys(ADVANCED_FIELD_TYPE) as [AdvancedFilterField, ...AdvancedFilterField[]],
    ),
    operator: z.enum(OPERATORS),
    value: text,
  })
  .strict()

const draftGroup = z
  .object({
    conditions: z.array(draftCondition).min(1).max(10),
    connector: z.enum(CONNECTORS),
  })
  .strict()

const advancedDraft = z
  .object({ connector: z.enum(CONNECTORS), groups: z.array(draftGroup).min(1).max(5) })
  .strict()

const simpleValues = z
  .object({
    amountOperator: z.enum(AMOUNT_OPERATORS),
    amountValue: z.string().max(30),
    contractor: z.string().max(20),
    emitterName: text,
    // Filtros salvos antes destes campos não os têm: voltam vazios em vez de sumirem da lista.
    emitterTaxId: z.string().max(20).default(''),
    issuedFrom: z.string().max(10).default(''),
    issuedTo: z.string().max(10).default(''),
    recipientCity: text,
    recipientName: text,
    recipientState: z.string().max(2),
  })
  .strict()

const savedFilter = z
  .object({
    advanced: advancedDraft,
    id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/u),
    mode: z.enum(['simple', 'advanced']),
    name: z.string().trim().min(1).max(NAME_MAX),
    numberFrom: z.string().max(9),
    numberTo: z.string().max(9),
    simple: simpleValues,
  })
  .strict()

export const savedProofFiltersSchema = z
  .object({ filters: z.array(savedFilter).max(SAVED_PROOF_FILTERS_MAX) })
  .strict()
  .refine((body) => new Set(body.filters.map((filter) => filter.id)).size === body.filters.length)
  .refine(
    (body) =>
      new Set(body.filters.map((filter) => filter.name.toLowerCase())).size === body.filters.length,
  )

export type SavedProofFilter = z.infer<typeof savedFilter>
export type SavedProofFilters = { readonly filters: readonly SavedProofFilter[] }

/** O que veio do banco: se o formato mudou ou o JSON foi mexido, a lista volta vazia em vez de quebrar a tela. */
export function readSavedProofFilters(
  preferences: Record<string, unknown> | null,
): SavedProofFilters {
  const parsed = savedProofFiltersSchema.safeParse(preferences)
  return parsed.success ? parsed.data : { filters: [] }
}
