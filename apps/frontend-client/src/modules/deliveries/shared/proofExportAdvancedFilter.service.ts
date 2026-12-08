/* Copyright (c) 2026 Ada Technology. MIT License. */

/**
 * Filtro avançado do PDF de comprovantes: grupos de condições ligados por E/OU, igual ao filtro de notas do painel.
 * ⚠️ Os campos, operadores e formatos de valor espelham `contractor-proof-advanced-filter.policy.ts` da API (o que o
 * servidor recusaria nunca sai daqui); o contrato `proofs.contract.ts` prende a tabela.
 */
export type AdvancedFilterField =
  | 'contractor'
  | 'emitterAddress'
  | 'emitterCity'
  | 'emitterName'
  | 'emitterState'
  | 'emitterTaxId'
  | 'issuedAt'
  | 'number'
  | 'recipientAddress'
  | 'recipientCity'
  | 'recipientName'
  | 'recipientState'
  | 'series'
  | 'totalAmount'

export type AdvancedFilterOperator =
  | 'contains'
  | 'eq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'neq'
  | 'notContains'

export type AdvancedFilterConnector = 'and' | 'or'

type FieldType = 'amount' | 'cnpj' | 'date' | 'number' | 'series' | 'state' | 'taxId' | 'text'

export const ADVANCED_FIELD_TYPE: Readonly<Record<AdvancedFilterField, FieldType>> = {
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
}

export const ADVANCED_FIELD_LABEL: Readonly<Record<AdvancedFilterField, string>> = {
  contractor: 'Contratante',
  emitterAddress: 'Endereço do emitente',
  emitterCity: 'Cidade do emitente',
  emitterName: 'Nome do emitente',
  emitterState: 'UF do emitente',
  emitterTaxId: 'CNPJ do emitente',
  issuedAt: 'Data de emissão',
  number: 'Número da nota',
  recipientAddress: 'Endereço do destinatário',
  recipientCity: 'Cidade do destinatário',
  recipientName: 'Nome do destinatário',
  recipientState: 'UF do destinatário',
  series: 'Série',
  totalAmount: 'Valor da nota',
}

const FIELD_ORDER: readonly AdvancedFilterField[] = [
  'number',
  'series',
  'issuedAt',
  'totalAmount',
  'contractor',
  'recipientName',
  'recipientAddress',
  'recipientCity',
  'recipientState',
  'emitterName',
  'emitterTaxId',
  'emitterAddress',
  'emitterCity',
  'emitterState',
]

export const ADVANCED_OPERATORS_BY_TYPE: Readonly<
  Record<FieldType, readonly AdvancedFilterOperator[]>
> = {
  amount: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'],
  cnpj: ['eq', 'neq'],
  date: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'],
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'],
  series: ['eq', 'neq'],
  state: ['eq', 'neq'],
  taxId: ['eq', 'neq'],
  text: ['contains', 'notContains', 'eq', 'neq'],
}

export const ADVANCED_OPERATOR_LABEL: Readonly<Record<AdvancedFilterOperator, string>> = {
  contains: 'contém',
  eq: 'é igual a',
  gt: 'maior que',
  gte: 'maior ou igual a',
  lt: 'menor que',
  lte: 'menor ou igual a',
  neq: 'é diferente de',
  notContains: 'não contém',
}

export const BRAZILIAN_STATES: readonly string[] = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
]

export const ADVANCED_MAX_GROUPS = 5
export const ADVANCED_MAX_CONDITIONS_PER_GROUP = 10
export const ADVANCED_MAX_CONDITIONS = 20

export type AdvancedFilterDraftCondition = Readonly<{
  field: AdvancedFilterField
  id: string
  operator: AdvancedFilterOperator
  value: string
}>

export type AdvancedFilterDraftGroup = Readonly<{
  conditions: readonly AdvancedFilterDraftCondition[]
  connector: AdvancedFilterConnector
  id: string
}>

export type AdvancedFilterDraft = Readonly<{
  connector: AdvancedFilterConnector
  groups: readonly AdvancedFilterDraftGroup[]
}>

/** O que vai ao servidor: sem ids, sem condição em branco, com o valor já no formato que ele aceita. */
export type AdvancedFilterRequest = Readonly<{
  connector: AdvancedFilterConnector
  groups: readonly Readonly<{
    conditions: readonly Readonly<{
      field: AdvancedFilterField
      operator: AdvancedFilterOperator
      value: string
    }>[]
    connector: AdvancedFilterConnector
  }>[]
}>

let counter = 0
function nextId(prefix: string): string {
  counter += 1
  return `${prefix}-${counter}`
}

/** Os campos que o cliente pode escolher; "Contratante" só quando a conta tem mais de um CNPJ vinculado. */
export function advancedFieldsAvailable(
  hasSeveralContractors: boolean,
): readonly AdvancedFilterField[] {
  return FIELD_ORDER.filter((field) => field !== 'contractor' || hasSeveralContractors)
}

export function operatorsForField(field: AdvancedFilterField): readonly AdvancedFilterOperator[] {
  return ADVANCED_OPERATORS_BY_TYPE[ADVANCED_FIELD_TYPE[field]]
}

export function createDraftCondition(
  field: AdvancedFilterField = 'number',
): AdvancedFilterDraftCondition {
  return { field, id: nextId('c'), operator: operatorsForField(field)[0] ?? 'eq', value: '' }
}

export function createDraftGroup(field?: AdvancedFilterField): AdvancedFilterDraftGroup {
  return { conditions: [createDraftCondition(field)], connector: 'and', id: nextId('g') }
}

export function createEmptyDraft(): AdvancedFilterDraft {
  return { connector: 'and', groups: [createDraftGroup()] }
}

export function countDraftConditions(draft: AdvancedFilterDraft): number {
  return draft.groups.reduce((total, group) => total + group.conditions.length, 0)
}

export function addDraftGroup(draft: AdvancedFilterDraft): AdvancedFilterDraft {
  if (draft.groups.length >= ADVANCED_MAX_GROUPS) return draft
  if (countDraftConditions(draft) >= ADVANCED_MAX_CONDITIONS) return draft
  return { ...draft, groups: [...draft.groups, createDraftGroup()] }
}

export function addDraftCondition(
  draft: AdvancedFilterDraft,
  groupId: string,
): AdvancedFilterDraft {
  if (countDraftConditions(draft) >= ADVANCED_MAX_CONDITIONS) return draft
  return {
    ...draft,
    groups: draft.groups.map((group) =>
      group.id !== groupId || group.conditions.length >= ADVANCED_MAX_CONDITIONS_PER_GROUP
        ? group
        : { ...group, conditions: [...group.conditions, createDraftCondition()] },
    ),
  }
}

/** Tirar a última condição do último grupo deixa a tela com uma condição em branco, nunca sem nenhuma. */
export function removeDraftCondition(
  draft: AdvancedFilterDraft,
  groupId: string,
  conditionId: string,
): AdvancedFilterDraft {
  const groups = draft.groups
    .map((group) =>
      group.id === groupId
        ? {
            ...group,
            conditions: group.conditions.filter((condition) => condition.id !== conditionId),
          }
        : group,
    )
    .filter((group) => group.conditions.length > 0)
  return groups.length === 0 ? createEmptyDraft() : { ...draft, groups }
}

export function updateDraftCondition(
  draft: AdvancedFilterDraft,
  groupId: string,
  conditionId: string,
  change: Partial<Pick<AdvancedFilterDraftCondition, 'field' | 'operator' | 'value'>>,
): AdvancedFilterDraft {
  return {
    ...draft,
    groups: draft.groups.map((group) =>
      group.id !== groupId
        ? group
        : {
            ...group,
            conditions: group.conditions.map((condition) => {
              if (condition.id !== conditionId) return condition
              if (change.field === undefined || change.field === condition.field) {
                return { ...condition, ...change }
              }
              // Outro campo é outro tipo de valor: o operador e o valor do anterior não valem mais.
              return {
                ...condition,
                field: change.field,
                operator: operatorsForField(change.field)[0] ?? 'eq',
                value: '',
              }
            }),
          },
    ),
  }
}

export function setDraftGroupConnector(
  draft: AdvancedFilterDraft,
  groupId: string,
  connector: AdvancedFilterConnector,
): AdvancedFilterDraft {
  return {
    ...draft,
    groups: draft.groups.map((group) => (group.id === groupId ? { ...group, connector } : group)),
  }
}

type NormalizedValue = Readonly<
  { kind: 'blank' } | { kind: 'invalid' } | { kind: 'ok'; value: string }
>

/** AAAA-MM-DD de um dia que existe (o campo de data do navegador já entrega neste formato). */
function isRealIsoDate(value: string): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

function normalizeValue(type: FieldType, raw: string): NormalizedValue {
  const value = raw.trim()
  if (value === '') return { kind: 'blank' }
  if (type === 'text') return value.length <= 80 ? { kind: 'ok', value } : { kind: 'invalid' }
  if (type === 'state') {
    const state = value.toUpperCase()
    return /^[A-Z]{2}$/u.test(state) ? { kind: 'ok', value: state } : { kind: 'invalid' }
  }
  if (type === 'taxId') {
    const digits = value.replace(/\D/gu, '')
    return /^([0-9]{11}|[0-9]{14})$/u.test(digits)
      ? { kind: 'ok', value: digits }
      : { kind: 'invalid' }
  }
  if (type === 'cnpj') {
    const digits = value.replace(/\D/gu, '')
    return /^[0-9]{14}$/u.test(digits) ? { kind: 'ok', value: digits } : { kind: 'invalid' }
  }
  if (type === 'date') return isRealIsoDate(value) ? { kind: 'ok', value } : { kind: 'invalid' }
  if (type === 'series')
    return /^[0-9]{1,3}$/u.test(value) ? { kind: 'ok', value } : { kind: 'invalid' }
  if (type === 'number')
    return /^[1-9][0-9]{0,8}$/u.test(value) ? { kind: 'ok', value } : { kind: 'invalid' }
  // Valor: "1.234,56" (pt-BR) ou "1234.56"; com vírgula, o ponto é separador de milhar.
  const amount = value.includes(',') ? value.replaceAll('.', '').replace(',', '.') : value
  return /^[0-9]{1,12}(\.[0-9]{1,2})?$/u.test(amount)
    ? { kind: 'ok', value: amount }
    : { kind: 'invalid' }
}

export type NormalizedAdvancedFilter = Readonly<{
  /** Condições com valor preenchido mas fora do formato: bloqueiam o botão de gerar. */
  invalidCount: number
  request: AdvancedFilterRequest | undefined
}>

/** Condição sem valor é ignorada (linha ainda não preenchida); sem nenhuma condição não há filtro avançado. */
export function normalizeAdvancedFilter(draft: AdvancedFilterDraft): NormalizedAdvancedFilter {
  let invalidCount = 0
  const groups = draft.groups.flatMap((group) => {
    const conditions = group.conditions.flatMap((condition) => {
      const normalized = normalizeValue(ADVANCED_FIELD_TYPE[condition.field], condition.value)
      if (normalized.kind === 'invalid') invalidCount += 1
      return normalized.kind === 'ok'
        ? [{ field: condition.field, operator: condition.operator, value: normalized.value }]
        : []
    })
    return conditions.length === 0 ? [] : [{ conditions, connector: group.connector }]
  })
  if (groups.length === 0) return { invalidCount, request: undefined }
  return { invalidCount, request: { connector: draft.connector, groups } }
}

function displayValue(condition: Readonly<{ field: AdvancedFilterField; value: string }>): string {
  if (ADVANCED_FIELD_TYPE[condition.field] !== 'date') return condition.value
  const [year, month, day] = condition.value.split('-')
  return `${day}/${month}/${year}`
}

/** "Valor da nota maior que 100 E Nome do destinatário contém Franca"; grupos entre parênteses. */
export function describeAdvancedFilter(request: AdvancedFilterRequest): string {
  const join = (connector: AdvancedFilterConnector): string =>
    connector === 'and' ? ' E ' : ' OU '
  const groups = request.groups.map((group) => {
    const text = group.conditions
      .map(
        (condition) =>
          `${ADVANCED_FIELD_LABEL[condition.field]} ${ADVANCED_OPERATOR_LABEL[condition.operator]} ${displayValue(condition)}`,
      )
      .join(join(group.connector))
    return request.groups.length > 1 && group.conditions.length > 1 ? `(${text})` : text
  })
  return groups.join(join(request.connector))
}

/** Os campos do modo simples; cada um preenchido vira uma condição E do mesmo grupo. */
export type SimpleFilterValues = Readonly<{
  amountOperator: AdvancedFilterOperator
  amountValue: string
  contractor: string
  emitterName: string
  emitterTaxId: string
  issuedFrom: string
  issuedTo: string
  recipientCity: string
  recipientName: string
  recipientState: string
}>

export const EMPTY_SIMPLE_FILTER: SimpleFilterValues = {
  amountOperator: 'gte',
  amountValue: '',
  contractor: '',
  emitterName: '',
  emitterTaxId: '',
  issuedFrom: '',
  issuedTo: '',
  recipientCity: '',
  recipientName: '',
  recipientState: '',
}

export function simpleFilterToDraft(values: SimpleFilterValues): AdvancedFilterDraft {
  const entries: ReadonlyArray<readonly [AdvancedFilterField, AdvancedFilterOperator, string]> = [
    ['contractor', 'eq', values.contractor],
    ['totalAmount', values.amountOperator, values.amountValue],
    ['recipientName', 'contains', values.recipientName],
    ['recipientCity', 'contains', values.recipientCity],
    ['recipientState', 'eq', values.recipientState],
    ['emitterName', 'contains', values.emitterName],
    ['emitterTaxId', 'eq', values.emitterTaxId],
    ['issuedAt', 'gte', values.issuedFrom],
    ['issuedAt', 'lte', values.issuedTo],
  ]
  const conditions = entries.flatMap(([field, operator, value]) =>
    value.trim() === '' ? [] : [{ field, id: nextId('s'), operator, value }],
  )
  if (conditions.length === 0) return createEmptyDraft()
  return { connector: 'and', groups: [{ conditions, connector: 'and', id: nextId('g') }] }
}

export const SAVED_FILTERS_MAX = 20
const SAVED_NAME_MAX = 60

/** O filtro como o cliente o deixou na tela (texto sem normalizar), guardado no servidor por usuário. */
export type SavedProofFilter = Readonly<{
  advanced: Readonly<{
    connector: AdvancedFilterConnector
    groups: readonly Readonly<{
      conditions: readonly Readonly<{
        field: AdvancedFilterField
        operator: AdvancedFilterOperator
        value: string
      }>[]
      connector: AdvancedFilterConnector
    }>[]
  }>
  id: string
  mode: 'advanced' | 'simple'
  name: string
  numberFrom: string
  numberTo: string
  simple: SimpleFilterValues
}>

export function newSavedFilterId(): string {
  return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

export function draftToSavedAdvanced(draft: AdvancedFilterDraft): SavedProofFilter['advanced'] {
  return {
    connector: draft.connector,
    groups: draft.groups.map((group) => ({
      conditions: group.conditions.map(({ field, operator, value }) => ({
        field,
        operator,
        value,
      })),
      connector: group.connector,
    })),
  }
}

export function savedAdvancedToDraft(advanced: SavedProofFilter['advanced']): AdvancedFilterDraft {
  const groups = advanced.groups
    .filter((group) => group.conditions.length > 0)
    .map((group) => ({
      conditions: group.conditions.map((condition) => ({ ...condition, id: nextId('c') })),
      connector: group.connector,
      id: nextId('g'),
    }))
  return groups.length === 0 ? createEmptyDraft() : { connector: advanced.connector, groups }
}

export function normalizeSavedFilterName(name: string): string {
  return name.trim().slice(0, SAVED_NAME_MAX)
}

/** Mesmo nome (sem ligar para caixa) troca o filtro que já existe; nome novo entra no fim, até o limite. */
export function upsertSavedFilter(
  list: readonly SavedProofFilter[],
  filter: SavedProofFilter,
): Readonly<{ error: string | null; list: readonly SavedProofFilter[]; saved: SavedProofFilter }> {
  const lower = filter.name.toLowerCase()
  const existing = list.find((item) => item.name.toLowerCase() === lower)
  if (existing !== undefined) {
    const saved = { ...filter, id: existing.id }
    return {
      error: null,
      list: list.map((item) => (item.id === existing.id ? saved : item)),
      saved,
    }
  }
  if (list.length >= SAVED_FILTERS_MAX) {
    return {
      error: `Você já tem ${SAVED_FILTERS_MAX} filtros salvos. Exclua um para salvar outro.`,
      list,
      saved: filter,
    }
  }
  return { error: null, list: [...list, filter], saved: filter }
}

export function removeSavedFilter(
  list: readonly SavedProofFilter[],
  id: string,
): readonly SavedProofFilter[] {
  return list.filter((item) => item.id !== id)
}
