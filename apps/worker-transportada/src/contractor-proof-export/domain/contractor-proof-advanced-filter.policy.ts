/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Filtro avançado do PDF de comprovantes: grupos de condições ligados por E/OU, como o filtro de notas do
 * painel. ⚠️ Cópia por valor no worker (`contractor-proof-advanced-filter.policy.ts`): o contrato de paridade
 * compara o SQL que as duas pontas geram para o mesmo modelo (golden compartilhado).
 */
import { z } from 'zod'

export const ADVANCED_FILTER_MAX_GROUPS = 5
export const ADVANCED_FILTER_MAX_CONDITIONS_PER_GROUP = 10
export const ADVANCED_FILTER_MAX_CONDITIONS = 20
export const ADVANCED_FILTER_MAX_JSON_LENGTH = 6000
const MAX_TEXT_LENGTH = 80

export const ADVANCED_FIELD_TYPE = {
  contractor: 'taxId',
  emitterAddress: 'text',
  emitterCity: 'text',
  emitterName: 'text',
  emitterState: 'state',
  emitterTaxId: 'cnpj',
  issuedAt: 'date',
  number: 'number',
  recipientAddress: 'text',
  recipientCity: 'text',
  recipientName: 'text',
  recipientState: 'state',
  series: 'series',
  totalAmount: 'amount',
} as const

export type AdvancedFilterField = keyof typeof ADVANCED_FIELD_TYPE
type AdvancedFieldType = (typeof ADVANCED_FIELD_TYPE)[AdvancedFilterField]

export const ADVANCED_OPERATORS_BY_TYPE: Readonly<Record<AdvancedFieldType, readonly string[]>> = {
  amount: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'],
  cnpj: ['eq', 'neq'],
  date: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'],
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'],
  series: ['eq', 'neq'],
  state: ['eq', 'neq'],
  taxId: ['eq', 'neq'],
  text: ['contains', 'notContains', 'eq', 'neq'],
}

const VALUE_PATTERN_BY_TYPE: Readonly<Record<AdvancedFieldType, RegExp>> = {
  amount: /^[0-9]{1,12}(\.[0-9]{1,2})?$/u,
  cnpj: /^[0-9]{14}$/u,
  date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u,
  number: /^[1-9][0-9]{0,8}$/u,
  series: /^[0-9]{1,3}$/u,
  state: /^[A-Z]{2}$/u,
  taxId: /^([0-9]{11}|[0-9]{14})$/u,
  text: /^.{1,80}$/su,
}

/** Dia que existe no calendário: o Postgres recusa 2026-02-31 com erro, melhor 400 aqui. */
function isRealDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

const fieldSchema = z.enum(
  Object.keys(ADVANCED_FIELD_TYPE) as [AdvancedFilterField, ...AdvancedFilterField[]],
)

const conditionSchema = z
  .object({
    field: fieldSchema,
    operator: z.enum(['contains', 'eq', 'gt', 'gte', 'lt', 'lte', 'neq', 'notContains']),
    value: z.string().max(MAX_TEXT_LENGTH),
  })
  .strict()
  .superRefine((condition, context) => {
    const type = ADVANCED_FIELD_TYPE[condition.field]
    if (!ADVANCED_OPERATORS_BY_TYPE[type].includes(condition.operator)) {
      context.addIssue({ code: 'custom', message: 'operator' })
    }
    const value = type === 'text' ? condition.value.trim() : condition.value
    // O Postgres recusa o caractere nulo em texto: melhor 400 aqui do que 500 na consulta.
    if (value.includes(String.fromCharCode(0)) || !VALUE_PATTERN_BY_TYPE[type].test(value)) {
      context.addIssue({ code: 'custom', message: 'value' })
    } else if (type === 'date' && !isRealDate(value)) {
      context.addIssue({ code: 'custom', message: 'value' })
    }
  })

const groupSchema = z
  .object({
    conditions: z.array(conditionSchema).min(1).max(ADVANCED_FILTER_MAX_CONDITIONS_PER_GROUP),
    connector: z.enum(['and', 'or']),
  })
  .strict()

const modelSchema = z
  .object({
    connector: z.enum(['and', 'or']),
    groups: z.array(groupSchema).min(1).max(ADVANCED_FILTER_MAX_GROUPS),
  })
  .strict()
  .refine(
    (model) =>
      model.groups.reduce((total, group) => total + group.conditions.length, 0) <=
      ADVANCED_FILTER_MAX_CONDITIONS,
  )

export type AdvancedFilterCondition = {
  readonly field: AdvancedFilterField
  readonly operator: 'contains' | 'eq' | 'gt' | 'gte' | 'lt' | 'lte' | 'neq' | 'notContains'
  readonly value: string
}

export type AdvancedFilterModel = {
  readonly connector: 'and' | 'or'
  readonly groups: readonly {
    readonly conditions: readonly AdvancedFilterCondition[]
    readonly connector: 'and' | 'or'
  }[]
}

/** `null` quando o modelo é inválido; o texto livre é aparado e só o que o servidor entende passa. */
export function parseAdvancedFilter(raw: unknown): AdvancedFilterModel | null {
  const parsed = modelSchema.safeParse(raw)
  if (!parsed.success) return null
  return {
    connector: parsed.data.connector,
    groups: parsed.data.groups.map((group) => ({
      conditions: group.conditions.map((condition) => ({
        field: condition.field,
        operator: condition.operator,
        value:
          ADVANCED_FIELD_TYPE[condition.field] === 'text'
            ? condition.value.trim()
            : condition.value,
      })),
      connector: group.connector,
    })),
  }
}

/** Os CNPJ/CPF que o modelo pede como contratante, para a API conferir contra o vínculo da conta. */
export function advancedFilterTaxIds(model: AdvancedFilterModel): readonly string[] {
  return model.groups.flatMap((group) =>
    group.conditions.flatMap((condition) =>
      condition.field === 'contractor' ? [condition.value] : [],
    ),
  )
}
