/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T2.1 (C1/C2): os recortes do relatório do contratante — no prazo, devoluções, valor e tempos por cidade
 * e por cliente. Tudo sobre a base única de recorte e período (`withContractorScope`); cidade e cliente são os do
 * destinatário da nota (endereço mais antigo do participante, como a lista do portal). Cada lista traz no máximo 50
 * linhas por volume e o resto fecha em "Outros" pelo total, para a soma bater com o resumo.
 */
import { and, eq, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { PgSelect } from 'drizzle-orm/pg-core'

import { nfeAddresses, nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { tripDocuments } from '../../database/trip.schema.js'
import type {
  ContractorBreakdownList,
  ContractorDeliveryHoursRow,
  ContractorOnTimeRow,
  ContractorReturnReasonRow,
  ContractorReturnRecipientRow,
  ContractorStoppedRecipients,
  ContractorTopRecipientRow,
  ContractorValueSeries,
} from '../application/contractor-delivery-breakdown.types.js'
import {
  CONTRACTOR_BREAKDOWN_ROW_LIMIT,
  CONTRACTOR_RETURN_REASON_RAW_LIMIT,
  CONTRACTOR_TOP_RECIPIENT_LIMIT,
  groupReturnReasons,
  isFutureEmptyBucket,
  subtractDecimals,
  sumDecimals,
  toPercent,
  toVariationPercent,
} from '../domain/contractor-delivery-breakdown.policy.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import {
  assistantCityKeySql,
  assistantStateSql,
  toAssistantCityKey,
} from './contractor-assistant-city.support.js'
import { IS_DELIVERED, IS_RETURNED } from './contractor-delivery-stage.support.js'
import {
  ARRIVED,
  DELIVERED,
  ISSUED,
  LOADED,
  ON_TIME_CONDITION,
  REPORT_TIME_ZONE,
  WITH_ESTIMATE_CONDITION,
  countWhere,
  stageCondition,
  strictStageCondition,
  sumValueWhere,
  withContractorScope,
  type ContractorScopeDatabase as Database,
  type ContractorScopeInput,
} from './contractor-delivery-scope.support.js'

export const recipient = alias(nfeParticipants, 'breakdown_recipient')
export const MS_PER_DAY = 24 * 60 * 60 * 1000
/** Quem parou há mais tempo que isso antes do limite de inatividade deixou de ser recomendação: corta a varredura. */
export const STOPPED_RECIPIENT_LOOKBACK_DAYS = 365

export type ContractorBreakdownInput = ContractorScopeInput & {
  readonly period: ContractorDeliveryPeriod
}

/** O destinatário e o endereço dele entram depois do recorte; a seleção é explícita, só o tipo interno muda. */
export function withRecipient<T extends PgSelect>(query: T): T {
  const joined = query
    .leftJoin(
      recipient,
      and(
        eq(recipient.companyId, nfeDocuments.companyId),
        eq(recipient.documentId, nfeDocuments.id),
        eq(recipient.role, 'recipient'),
      ),
    )
    .leftJoin(
      nfeAddresses,
      and(
        eq(nfeAddresses.companyId, recipient.companyId),
        eq(nfeAddresses.participantId, recipient.id),
        eq(
          nfeAddresses.id,
          sql`(select a.id from nfe_addresses a where a.company_id = ${recipient.companyId} and a.participant_id = ${recipient.id} order by a.created_at, a.id limit 1)`,
        ),
      ),
    )

  return joined as unknown as T
}

export type Dimension = {
  /** A identidade do grupo: `''` quando o dado não existe. */
  readonly key: SQL<string>
  /** Como o portal mostra o grupo; `null` é "sem informação". */
  readonly label: SQL<string | null>
}

export const RECIPIENT: Dimension = {
  key: sql<string>`coalesce(${recipient.taxId}, '')`,
  label: sql<
    string | null
  >`nullif(max(coalesce(nullif(btrim(${recipient.legalName}), ''), nullif(btrim(${recipient.tradeName}), ''))), '')`,
}

/**
 * O cliente do relatório é a **raiz do CNPJ** (8 primeiros dígitos): filial com outro CNPJ é o mesmo cliente, e a
 * tabela não pode repetir "RETA ALIMENTOS" em três linhas. CPF e identificação ilegível seguem inteiros; o
 * rótulo vem do nome do grupo, como em `RECIPIENT`. A aba Recomendações continua no CNPJ inteiro (`RECIPIENT`).
 */
const RECIPIENT_DIGITS = sql`regexp_replace(coalesce(${recipient.taxId}, ''), '[^0-9]', '', 'g')`
export const RECIPIENT_GROUP: Dimension = {
  key: sql<string>`(case when length(${RECIPIENT_DIGITS}) = 14 then left(${RECIPIENT_DIGITS}, 8) else coalesce(${recipient.taxId}, '') end)`,
  label: RECIPIENT.label,
}

export const CITY_TEXT = sql<string>`(coalesce(btrim(${nfeAddresses.city}), '') || '/' || coalesce(btrim(${nfeAddresses.state}), ''))`
export const CITY: Dimension = {
  key: CITY_TEXT,
  label: sql<string | null>`nullif(max(${CITY_TEXT}), '/')`,
}

export type Measures = Readonly<Record<string, SQL>>

type GroupQuery = {
  readonly dimension: Dimension
  readonly having?: SQL
  readonly limit: number
  readonly measures: Measures
  readonly order: readonly SQL[]
}

type GroupRow = { readonly key: string; readonly label: string | null } & Readonly<
  Record<string, unknown>
>

function scopedGroups(database: Database, input: ContractorScopeInput, query: GroupQuery) {
  const base = database
    .select({ key: query.dimension.key, label: query.dimension.label, ...query.measures })
    .from(nfeDocuments)
    .$dynamic()
  const grouped = withRecipient(withContractorScope(base, database, input)).groupBy(
    query.dimension.key,
  )
  const filtered = query.having === undefined ? grouped : grouped.having(query.having)

  return filtered.orderBy(...query.order, query.dimension.key).limit(query.limit)
}

async function readTotals(
  database: Database,
  input: ContractorScopeInput,
  measures: Measures,
): Promise<Readonly<Record<string, unknown>>> {
  const [row] = await withRecipient(
    withContractorScope(database.select(measures).from(nfeDocuments).$dynamic(), database, input),
  )

  return row ?? {}
}

export function toNumber(value: unknown): number {
  return Number(value ?? 0)
}

function toDecimal(value: unknown): string {
  return typeof value === 'string' ? value : '0.00'
}

/** O total é maior que a soma das linhas mostradas: sobrou resto para a linha "Outros". */
function hasRemainder(totalVolume: number, rows: readonly { readonly volume: number }[]): boolean {
  return totalVolume > rows.reduce((sum, row) => sum + row.volume, 0)
}

const ON_TIME_MEASURES: Measures = {
  delivered: countWhere(IS_DELIVERED),
  onTime: countWhere(ON_TIME_CONDITION),
  withEstimate: countWhere(WITH_ESTIMATE_CONDITION),
}

function toOnTimeRow(
  row: { readonly key: string; readonly label: string | null } & Readonly<Record<string, unknown>>,
): ContractorOnTimeRow {
  const onTime = toNumber(row['onTime'])
  const withEstimate = toNumber(row['withEstimate'])

  return {
    delivered: toNumber(row['delivered']),
    label: row.label,
    onTime,
    onTimePercent: toPercent(onTime, withEstimate),
    withEstimate,
  }
}

async function summarizeOnTime(
  database: Database,
  input: ContractorBreakdownInput,
  dimension: Dimension,
): Promise<ContractorBreakdownList<ContractorOnTimeRow>> {
  const [groups, totals] = await Promise.all([
    scopedGroups(database, input, {
      dimension,
      having: sql`${ON_TIME_MEASURES['delivered']} > 0`,
      limit: CONTRACTOR_BREAKDOWN_ROW_LIMIT,
      measures: ON_TIME_MEASURES,
      order: [sql`${ON_TIME_MEASURES['delivered']} desc`],
    }),
    readTotals(database, input, ON_TIME_MEASURES),
  ])
  const rows = (groups as readonly GroupRow[]).map(toOnTimeRow)
  const total = toOnTimeRow({ key: '', label: null, ...totals })
  const isMissing = hasRemainder(
    total.delivered,
    rows.map((row) => ({ volume: row.delivered })),
  )
  const others: ContractorOnTimeRow = {
    delivered: total.delivered - sumOf(rows, 'delivered'),
    label: null,
    onTime: total.onTime - sumOf(rows, 'onTime'),
    onTimePercent: null,
    withEstimate: total.withEstimate - sumOf(rows, 'withEstimate'),
  }

  return {
    others: isMissing
      ? { ...others, onTimePercent: toPercent(others.onTime, others.withEstimate) }
      : null,
    rows,
  }
}

function sumOf<TRow>(rows: readonly TRow[], field: keyof TRow): number {
  return rows.reduce((sum, row) => sum + Number(row[field]), 0)
}

export function summarizeOnTimeByCity(database: Database, input: ContractorBreakdownInput) {
  return summarizeOnTime(database, input, CITY)
}

export function summarizeOnTimeByRecipient(database: Database, input: ContractorBreakdownInput) {
  return summarizeOnTime(database, input, RECIPIENT_GROUP)
}

const RETURN_MEASURES: Measures = {
  count: countWhere(IS_RETURNED),
  value: sumValueWhere(IS_RETURNED),
}
const HAS_RETURNS = sql`${RETURN_MEASURES['count']} > 0`

export async function summarizeReturnsByRecipient(
  database: Database,
  input: ContractorBreakdownInput,
): Promise<ContractorBreakdownList<ContractorReturnRecipientRow>> {
  const [groups, totals] = await Promise.all([
    scopedGroups(database, input, {
      dimension: RECIPIENT_GROUP,
      having: HAS_RETURNS,
      limit: CONTRACTOR_BREAKDOWN_ROW_LIMIT,
      measures: RETURN_MEASURES,
      order: [sql`${RETURN_MEASURES['count']} desc`],
    }),
    readTotals(database, input, RETURN_MEASURES),
  ])
  const rows = (groups as readonly GroupRow[]).map(
    (row): ContractorReturnRecipientRow => ({
      count: toNumber(row['count']),
      label: row.label,
      value: toDecimal(row['value']),
    }),
  )
  const totalCount = toNumber(totals['count'])
  if (
    !hasRemainder(
      totalCount,
      rows.map((row) => ({ volume: row.count })),
    )
  ) {
    return { others: null, rows }
  }

  return {
    others: {
      count: totalCount - sumOf(rows, 'count'),
      label: null,
      value: subtractDecimals(
        toDecimal(totals['value']),
        sumDecimals(rows.map((row) => row.value)),
      ),
    },
    rows,
  }
}

/**
 * O motivo é texto livre e o banco não tem `unaccent` (extensão exigiria migration): agrupa-se o texto cru (aparado)
 * em SQL e a junção por acento, caixa e espaço extra é feita em TypeScript sobre esses grupos.
 */
export async function summarizeReturnsByReason(
  database: Database,
  input: ContractorBreakdownInput,
): Promise<ContractorBreakdownList<ContractorReturnReasonRow>> {
  const rawReason = sql<string>`coalesce(btrim(${tripDocuments.returnReason}), '')`
  const [groups, totals] = await Promise.all([
    scopedGroups(database, input, {
      dimension: { key: rawReason, label: sql<string | null>`null` },
      having: HAS_RETURNS,
      limit: CONTRACTOR_RETURN_REASON_RAW_LIMIT,
      measures: RETURN_MEASURES,
      order: [sql`${RETURN_MEASURES['count']} desc`],
    }),
    readTotals(database, input, RETURN_MEASURES),
  ])
  const grouped = groupReturnReasons(
    (groups as readonly GroupRow[]).map((row) => ({
      count: toNumber(row['count']),
      reason: row.key === '' ? null : row.key,
      value: toDecimal(row['value']),
    })),
  )
  const rows = grouped.slice(0, CONTRACTOR_BREAKDOWN_ROW_LIMIT)
  const totalCount = toNumber(totals['count'])
  if (
    !hasRemainder(
      totalCount,
      rows.map((row) => ({ volume: row.count })),
    )
  ) {
    return { others: null, rows }
  }

  return {
    others: {
      count: totalCount - sumOf(rows, 'count'),
      reason: null,
      value: subtractDecimals(
        toDecimal(totals['value']),
        sumDecimals(rows.map((row) => row.value)),
      ),
    },
    rows,
  }
}

export async function listTopRecipients(
  database: Database,
  input: ContractorBreakdownInput,
): Promise<readonly ContractorTopRecipientRow[]> {
  const measures: Measures = {
    delivered: countWhere(IS_DELIVERED),
    value: sumValueWhere(IS_DELIVERED),
  }
  const groups = await scopedGroups(database, input, {
    dimension: RECIPIENT_GROUP,
    having: sql`${measures['delivered']} > 0`,
    limit: CONTRACTOR_TOP_RECIPIENT_LIMIT,
    measures,
    order: [sql`sum(${nfeDocuments.totalValue}) filter (where ${IS_DELIVERED}) desc nulls last`],
  })

  return (groups as readonly GroupRow[]).map((row) => ({
    delivered: toNumber(row['delivered']),
    label: row.label,
    value: toDecimal(row['value']),
  }))
}

type SeriesUnit = 'month' | 'week'

/**
 * Valor entregue por bucket (semana ISO, mês), no fuso do Brasil, dentro de uma janela. `shiftMs` leva a janela
 * anterior para o mesmo eixo da atual, e as duas séries se juntam por bucket. Literais inlinados: como parâmetro, o
 * GROUP BY não reconhece a expressão do SELECT.
 */
async function readValueBuckets(
  database: Database,
  input: ContractorScopeInput & { readonly window: ContractorDeliveryPeriod },
  options: { readonly shiftMs: number; readonly unit: SeriesUnit },
): Promise<ReadonlyMap<string, string>> {
  const format = sql.raw(options.unit === 'week' ? `'YYYY-MM-DD'` : `'YYYY-MM'`)
  const truncate = sql.raw(`'${options.unit}'`)
  const shifted = sql`(${DELIVERED} + (${sql.raw(String(Math.trunc(options.shiftMs)))} * interval '1 millisecond'))`
  const bucket = sql<
    string | null
  >`to_char(date_trunc(${truncate}, ${shifted} at time zone ${REPORT_TIME_ZONE}), ${format})`
  const inWindow = sql`${IS_DELIVERED} and ${DELIVERED} >= ${input.window.from.toISOString()}::timestamptz and ${DELIVERED} < ${input.window.until.toISOString()}::timestamptz`
  const rows = await withContractorScope(
    database
      .select({ bucket, value: sumValueWhere(inWindow) })
      .from(nfeDocuments)
      .$dynamic(),
    database,
    input,
  ).groupBy(bucket)

  return new Map(rows.flatMap((row) => (row.bucket === null ? [] : [[row.bucket, row.value]])))
}

export function previousPeriodOf(period: ContractorDeliveryPeriod): ContractorDeliveryPeriod {
  const length = period.until.getTime() - period.from.getTime()

  return { from: new Date(period.from.getTime() - length), until: period.from }
}

async function summarizeValueSeries(
  database: Database,
  input: ContractorBreakdownInput,
  unit: SeriesUnit,
): Promise<ContractorValueSeries> {
  const previous = previousPeriodOf(input.period)
  const shiftMs = input.period.until.getTime() - input.period.from.getTime()
  const [current, earlier] = await Promise.all([
    readValueBuckets(database, { ...input, window: input.period }, { shiftMs: 0, unit }),
    readValueBuckets(database, { ...input, period: previous, window: previous }, { shiftMs, unit }),
  ])
  const buckets = [...new Set([...current.keys(), ...earlier.keys()])].sort()
  const now = new Date()
  const rows = buckets
    .map((bucket) => ({
      bucket,
      previousValue: earlier.get(bucket) ?? '0.00',
      value: current.get(bucket) ?? '0.00',
    }))
    .filter((row) => !isFutureEmptyBucket(row.bucket, row, now))
  const total = sumDecimals(rows.map((row) => row.value))
  const previousTotal = sumDecimals(rows.map((row) => row.previousValue))

  return {
    previousTotal,
    rows,
    total,
    variationPercent: toVariationPercent(total, previousTotal),
  }
}

export function summarizeDeliveredValueByWeek(database: Database, input: ContractorBreakdownInput) {
  return summarizeValueSeries(database, input, 'week')
}

export function summarizeDeliveredValueByMonth(
  database: Database,
  input: ContractorBreakdownInput,
) {
  return summarizeValueSeries(database, input, 'month')
}

function hoursSumWhere(
  from: SQL,
  to: SQL,
  condition: (from: SQL, to: SQL) => SQL = stageCondition,
): SQL<number | null> {
  return sql<
    number | null
  >`sum(extract(epoch from (${to} - ${from})) / 3600.0) filter (where ${condition(from, to)})`.mapWith(
    (value: unknown) => (value === null ? null : Number(value)),
  )
}

const HOURS_MEASURES: Measures = {
  delivered: countWhere(IS_DELIVERED),
  issuedHours: hoursSumWhere(ISSUED, DELIVERED),
  issuedSamples: countWhere(stageCondition(ISSUED, DELIVERED)),
  loadedHours: hoursSumWhere(LOADED, DELIVERED),
  loadedSamples: countWhere(stageCondition(LOADED, DELIVERED)),
  toArrivalHours: hoursSumWhere(LOADED, ARRIVED, strictStageCondition),
  toArrivalSamples: countWhere(strictStageCondition(LOADED, ARRIVED)),
}

function averageOf(hours: unknown, samples: number): number | null {
  if (hours === null || hours === undefined || samples === 0) return null
  return Math.round((Number(hours) / samples) * 10) / 10
}

function toHoursRow(
  row: { readonly key: string; readonly label: string | null } & Readonly<Record<string, unknown>>,
): ContractorDeliveryHoursRow {
  const issuedSamples = toNumber(row['issuedSamples'])
  const loadedSamples = toNumber(row['loadedSamples'])

  const toArrivalSamples = toNumber(row['toArrivalSamples'])

  return {
    // O cheguei → entreguei vem dos eventos do motorista (`overlayArrivalToDelivery`), não do carimbo da parada.
    arrivedToDeliveredHours: null,
    arrivedToDeliveredSamples: 0,
    delivered: toNumber(row['delivered']),
    issuedToDeliveredHours: averageOf(row['issuedHours'], issuedSamples),
    issuedToDeliveredSamples: issuedSamples,
    label: row.label,
    loadedToArrivedHours: averageOf(row['toArrivalHours'], toArrivalSamples),
    loadedToArrivedSamples: toArrivalSamples,
    loadedToDeliveredHours: averageOf(row['loadedHours'], loadedSamples),
    loadedToDeliveredSamples: loadedSamples,
  }
}

/**
 * Spec 354 T4.2: as horas de **uma** cidade, agrupada pela chave sem acento (as grafias do cadastro somam juntas).
 * Mesmas medidas da tabela por cidade, mas sem o teto de 50 linhas: a cidade pedida nunca cai no "Outros".
 */
export async function summarizeDeliveryHoursForCity(
  database: Database,
  input: ContractorBreakdownInput & {
    readonly city: { readonly name: string; readonly state: string }
  },
): Promise<ContractorDeliveryHoursRow | null> {
  const key = sql<string>`(${assistantCityKeySql(nfeAddresses.city)} || '/' || ${assistantStateSql(nfeAddresses.state)})`
  const target = `${toAssistantCityKey(input.city.name)}/${input.city.state.trim().toUpperCase()}`
  const [row] = (await scopedGroups(database, input, {
    dimension: { key, label: CITY.label },
    having: sql`${HOURS_MEASURES['delivered']} > 0 and ${key} = ${target}`,
    limit: 1,
    measures: HOURS_MEASURES,
    order: [],
  })) as readonly GroupRow[]

  return row === undefined ? null : toHoursRow(row)
}

/** A média do "Outros" sai das somas de horas e de amostras (média de médias seria errada). */
export async function summarizeDeliveryHoursByCity(
  database: Database,
  input: ContractorBreakdownInput,
): Promise<ContractorBreakdownList<ContractorDeliveryHoursRow>> {
  const [groups, totals] = await Promise.all([
    scopedGroups(database, input, {
      dimension: CITY,
      having: sql`${HOURS_MEASURES['delivered']} > 0`,
      limit: CONTRACTOR_BREAKDOWN_ROW_LIMIT,
      measures: HOURS_MEASURES,
      order: [sql`${HOURS_MEASURES['delivered']} desc`],
    }),
    readTotals(database, input, HOURS_MEASURES),
  ])
  const raw = groups as readonly GroupRow[]
  const rows = raw.map(toHoursRow)
  const totalDelivered = toNumber(totals['delivered'])
  if (
    !hasRemainder(
      totalDelivered,
      rows.map((row) => ({ volume: row.delivered })),
    )
  ) {
    return { others: null, rows }
  }
  const remainder = (hoursField: string, samplesField: string) => {
    const samples =
      toNumber(totals[samplesField]) -
      raw.reduce((sum, row) => sum + toNumber(row[samplesField]), 0)
    const hours =
      Number(totals[hoursField] ?? 0) -
      raw.reduce((sum, row) => sum + Number(row[hoursField] ?? 0), 0)
    return { average: averageOf(hours, samples), samples }
  }
  const issued = remainder('issuedHours', 'issuedSamples')
  const loaded = remainder('loadedHours', 'loadedSamples')
  const toArrival = remainder('toArrivalHours', 'toArrivalSamples')

  return {
    others: {
      arrivedToDeliveredHours: null,
      arrivedToDeliveredSamples: 0,
      delivered: totalDelivered - sumOf(rows, 'delivered'),
      issuedToDeliveredHours: issued.average,
      issuedToDeliveredSamples: issued.samples,
      label: null,
      loadedToArrivedHours: toArrival.average,
      loadedToArrivedSamples: toArrival.samples,
      loadedToDeliveredHours: loaded.average,
      loadedToDeliveredSamples: loaded.samples,
    },
    rows,
  }
}

/**
 * Clientes com pedido e sem nota emitida há mais de `inactiveDays` dias. A varredura é limitada às notas emitidas até
 * `STOPPED_RECIPIENT_LOOKBACK_DAYS` antes desse limite (e todas as mais novas, para a última nota valer).
 * É a consulta que a aba Recomendações reaproveita (B1).
 */
export async function listStoppedRecipients(
  database: Database,
  input: ContractorScopeInput & { readonly inactiveDays: number; readonly now: Date },
): Promise<ContractorStoppedRecipients> {
  const lastOrder = sql`max(${nfeDocuments.issuedAt})`
  const threshold = new Date(input.now.getTime() - input.inactiveDays * MS_PER_DAY)
  const measures: Measures = {
    lastOrderAt: sql<string | null>`${lastOrder}`.mapWith((value: unknown) =>
      value === null ? null : new Date(String(value)).toISOString(),
    ),
    orders: countWhere(sql`true`),
  }
  const issuedSince = new Date(threshold.getTime() - STOPPED_RECIPIENT_LOOKBACK_DAYS * MS_PER_DAY)
  const query: GroupQuery = {
    dimension: RECIPIENT_GROUP,
    having: sql`${RECIPIENT_GROUP.key} <> '' and ${lastOrder} < ${threshold.toISOString()}::timestamptz`,
    limit: CONTRACTOR_BREAKDOWN_ROW_LIMIT,
    measures,
    order: [sql`${lastOrder} desc`],
  }
  const countable = withRecipient(
    withContractorScope(
      database.select({ key: RECIPIENT_GROUP.key }).from(nfeDocuments).$dynamic(),
      database,
      { ...input, issuedSince },
    ),
  )
    .groupBy(RECIPIENT_GROUP.key)
    .having(query.having ?? sql`true`)
    .as('stopped_recipients')
  const [groups, [counted]] = await Promise.all([
    scopedGroups(database, { ...input, issuedSince }, query),
    database.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(countable),
  ])

  return {
    inactiveDays: input.inactiveDays,
    rows: (groups as readonly GroupRow[]).flatMap((row) => {
      const lastOrderAt = row['lastOrderAt']
      if (typeof lastOrderAt !== 'string') return []
      return [
        {
          daysSinceLastOrder: Math.floor(
            (input.now.getTime() - Date.parse(lastOrderAt)) / MS_PER_DAY,
          ),
          label: row.label,
          lastOrderAt,
          orders: toNumber(row['orders']),
        },
      ]
    }),
    total: counted?.total ?? 0,
  }
}
