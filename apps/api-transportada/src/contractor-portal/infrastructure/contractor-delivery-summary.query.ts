/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { nfeDocuments } from '../../database/nfe.schema.js'
import { tripStops } from '../../database/trip.schema.js'
import type {
  ContractorDeliveryDay,
  ContractorDeliveryForecast,
  ContractorDeliverySummaryCounts,
  ContractorDeliveryTimes,
  ContractorStageDuration,
} from '../application/contractor-portal.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import {
  IS_DELIVERED,
  IS_IN_TRANSIT,
  IS_RETURNED,
  IS_WAITING,
  buildLateCondition,
} from './contractor-delivery-stage.support.js'
import { summarizeContractorArrivalToDelivery } from './contractor-recipient-dwell.query.js'
import {
  ARRIVED,
  DELIVERED,
  ISSUED,
  LOADED,
  ON_TIME_CONDITION,
  REPORT_TIME_ZONE,
  SEPARATED,
  WITH_ESTIMATE_CONDITION,
  countWhere,
  stageCondition,
  strictStageCondition,
  sumValueWhere,
  withContractorScope,
  type ContractorScopeDatabase as Database,
  type ContractorScopeInput,
} from './contractor-delivery-scope.support.js'

type SummaryInput = ContractorScopeInput & {
  readonly now: Date
  readonly period: ContractorDeliveryPeriod
}

function averageHours(
  from: SQL,
  to: SQL,
  condition: (from: SQL, to: SQL) => SQL = stageCondition,
): SQL<number | null> {
  return sql<
    number | null
  >`avg(extract(epoch from (${to} - ${from})) / 3600.0) filter (where ${condition(from, to)})`.mapWith(
    (value: unknown) => (value === null ? null : Number(value)),
  )
}

/**
 * Contagem no banco, sobre **todas** as notas do contratante dentro do período — a mesma condição
 * da lista. `exists` no recorte (não `join`): a nota que casa como emitente e como destinatário
 * conta uma vez.
 */
/**
 * Contagem no banco, sobre **todas** as notas do contratante dentro do período — a mesma condição
 * da lista.
 */
export async function summarizeContractorDeliveries(
  database: Database,
  input: SummaryInput,
): Promise<ContractorDeliverySummaryCounts> {
  const [row] = await withContractorScope(
    database
      .select({
        delivered: countWhere(IS_DELIVERED),
        inTransit: countWhere(IS_IN_TRANSIT),
        late: countWhere(buildLateCondition(input.now)),
        returned: countWhere(IS_RETURNED),
        total: sql<number>`count(distinct ${nfeDocuments.id})`.mapWith(Number),
        waiting: countWhere(IS_WAITING),
      })
      .from(nfeDocuments)
      .$dynamic(),
    database,
    input,
  )

  return {
    delivered: row?.delivered ?? 0,
    inTransit: row?.inTransit ?? 0,
    late: row?.late ?? 0,
    returned: row?.returned ?? 0,
    total: row?.total ?? 0,
    waiting: row?.waiting ?? 0,
  }
}

function toStage(hours: number | null, samples: number): ContractorStageDuration {
  return { hours: hours === null ? null : Math.round(hours * 10) / 10, samples }
}

/**
 * Tempos médios de cada etapa (em horas) sobre as notas do período que têm os dois carimbos, o
 * cumprimento da previsão e as entregas por dia. Sem carimbo a nota fica fora daquela etapa — nunca
 * conta como zero.
 */
export async function summarizeContractorDeliveryTimes(
  database: Database,
  input: SummaryInput,
): Promise<ContractorDeliveryTimes> {
  const [row] = await withContractorScope(
    database
      .select({
        issuedToDelivered: averageHours(ISSUED, DELIVERED),
        issuedToDeliveredSamples: countWhere(stageCondition(ISSUED, DELIVERED)),
        issuedToSeparated: averageHours(ISSUED, SEPARATED, strictStageCondition),
        issuedToSeparatedSamples: countWhere(strictStageCondition(ISSUED, SEPARATED)),
        loadedToArrived: averageHours(LOADED, ARRIVED, strictStageCondition),
        loadedToArrivedSamples: countWhere(strictStageCondition(LOADED, ARRIVED)),
        loadedToDelivered: averageHours(LOADED, DELIVERED),
        loadedToDeliveredSamples: countWhere(stageCondition(LOADED, DELIVERED)),
        onTime: countWhere(ON_TIME_CONDITION),
        separatedToLoaded: averageHours(SEPARATED, LOADED, strictStageCondition),
        separatedToLoadedSamples: countWhere(strictStageCondition(SEPARATED, LOADED)),
        valueDelivered: sumValueWhere(IS_DELIVERED),
        valueInTransit: sumValueWhere(IS_IN_TRANSIT),
        valueTotal: sumValueWhere(sql`true`),
        withEstimate: countWhere(WITH_ESTIMATE_CONDITION),
      })
      .from(nfeDocuments)
      .$dynamic(),
    database,
    input,
  )

  const issuedToDeliveredHours = row?.issuedToDelivered ?? null
  const loadedToDeliveredHours = row?.loadedToDelivered ?? null
  const [arrivedToDelivered, daily, forecast] = await Promise.all([
    summarizeContractorArrivalToDelivery(database, input),
    listDeliveredPerDay(database, input),
    forecastOpenDeliveries(database, { ...input, issuedToDeliveredHours, loadedToDeliveredHours }),
  ])

  return {
    daily,
    forecast,
    onTime: row?.onTime ?? 0,
    stages: {
      arrivedToDelivered: toStage(arrivedToDelivered.hours, arrivedToDelivered.samples),
      issuedToDelivered: toStage(
        row?.issuedToDelivered ?? null,
        row?.issuedToDeliveredSamples ?? 0,
      ),
      issuedToSeparated: toStage(
        row?.issuedToSeparated ?? null,
        row?.issuedToSeparatedSamples ?? 0,
      ),
      loadedToArrived: toStage(row?.loadedToArrived ?? null, row?.loadedToArrivedSamples ?? 0),
      loadedToDelivered: toStage(
        row?.loadedToDelivered ?? null,
        row?.loadedToDeliveredSamples ?? 0,
      ),
      separatedToLoaded: toStage(
        row?.separatedToLoaded ?? null,
        row?.separatedToLoadedSamples ?? 0,
      ),
    },
    value: {
      delivered: row?.valueDelivered ?? '0.00',
      inTransit: row?.valueInTransit ?? '0.00',
      total: row?.valueTotal ?? '0.00',
    },
    withEstimate: row?.withEstimate ?? 0,
  }
}

/** Entregas por dia (fuso do Brasil) dentro do período; dia sem entrega não vem. */
async function listDeliveredPerDay(
  database: Database,
  input: SummaryInput,
): Promise<readonly ContractorDeliveryDay[]> {
  const day = sql<
    string | null
  >`to_char(${DELIVERED} at time zone ${REPORT_TIME_ZONE}, 'YYYY-MM-DD')`
  const rows = await withContractorScope(
    database
      .select({
        day,
        delivered: countWhere(
          sql`${IS_DELIVERED} and ${DELIVERED} >= ${input.period.from.toISOString()}::timestamptz and ${DELIVERED} < ${input.period.until.toISOString()}::timestamptz`,
        ),
      })
      .from(nfeDocuments)
      .$dynamic(),
    database,
    input,
  )
    .groupBy(day)
    .orderBy(day)

  return rows.flatMap((row) =>
    row.day === null || row.delivered === 0 ? [] : [{ day: row.day, delivered: row.delivered }],
  )
}

/**
 * Previsão de conclusão das notas em aberto. A previsão da parada vale quando existe; sem ela, a
 * nota a caminho termina em "carregada + tempo médio carregada→entregue" e a em separação em
 * "emitida + tempo médio emitida→entregue" — médias deste mesmo período, do mesmo contratante.
 */
async function forecastOpenDeliveries(
  database: Database,
  input: SummaryInput & {
    readonly issuedToDeliveredHours: number | null
    readonly loadedToDeliveredHours: number | null
  },
): Promise<ContractorDeliveryForecast> {
  const byAverage = (start: SQL, hours: number | null): SQL =>
    hours === null
      ? sql`null::timestamptz`
      : sql`(${start} + (${hours}::float8 * interval '1 hour'))`
  const expectedAt = sql`(case when ${IS_IN_TRANSIT} then coalesce(${tripStops.estimatedArrivalAt}, ${byAverage(LOADED, input.loadedToDeliveredHours)}, ${byAverage(ISSUED, input.issuedToDeliveredHours)}) when ${IS_WAITING} then ${byAverage(ISSUED, input.issuedToDeliveredHours)} end)`
  const now = sql`${input.now.toISOString()}::timestamptz`
  const [row] = await withContractorScope(
    database
      .select({
        completesBy: sql<string | null>`max(${expectedAt})`.mapWith((value: unknown) =>
          value === null ? null : new Date(String(value)).toISOString(),
        ),
        open: countWhere(sql`(${IS_IN_TRANSIT} or ${IS_WAITING})`),
        overdue: countWhere(sql`${expectedAt} < ${now}`),
        remainingHours: sql<
          number | null
        >`avg(extract(epoch from (${expectedAt} - ${now})) / 3600.0) filter (where ${expectedAt} >= ${now})`.mapWith(
          (value: unknown) => (value === null ? null : Math.round(Number(value) * 10) / 10),
        ),
        withForecast: countWhere(sql`${expectedAt} is not null`),
      })
      .from(nfeDocuments)
      .$dynamic(),
    database,
    input,
  )

  return {
    completesBy: row?.completesBy ?? null,
    open: row?.open ?? 0,
    overdue: row?.overdue ?? 0,
    remainingHours: row?.remainingHours ?? null,
    withForecast: row?.withForecast ?? 0,
  }
}
