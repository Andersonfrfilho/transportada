/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * ⚠️ Cópia por valor, em SQL, de `contractor-delivery-stage.support.ts` da API (as mesmas condições de
 * situação e período do filtro da lista do portal). O contrato `proof-stage-sql-parity.contract.ts`
 * renderiza os dois lados e compara o texto (sem o `::timestamptz`, que o SQL cru exige); sem isso o PDF sairia com notas diferentes das da tela.
 */
import { sql, type SQL } from 'drizzle-orm'

const SEPARATION = sql.raw('trip_documents.separation_status')

export const IS_RETURNED: SQL = sql`coalesce(${SEPARATION} = 'returned', false)`
export const IS_DELIVERED: SQL = sql`(not ${IS_RETURNED} and (trip_documents.delivered_at is not null or coalesce(${SEPARATION} = 'delivered', false)))`
export const IS_IN_TRANSIT: SQL = sql`(not ${IS_RETURNED} and not ${IS_DELIVERED} and coalesce(trips.status in ('dispatched', 'in_transit'), false))`
export const IS_LOADING: SQL = sql`(not ${IS_RETURNED} and not ${IS_DELIVERED} and not ${IS_IN_TRANSIT} and coalesce(${SEPARATION} = 'loaded', false))`
export const IS_WAITING: SQL = sql`(not ${IS_RETURNED} and not ${IS_DELIVERED} and not ${IS_IN_TRANSIT})`

export const PRIORITY_RANK: SQL = sql`(case when ${IS_IN_TRANSIT} or ${IS_LOADING} then 0 when ${IS_RETURNED} or ${IS_DELIVERED} then 2 else 1 end)`

const CLOSED_AT: SQL = sql`coalesce(trip_documents.delivered_at, trip_documents.returned_at, trip_documents.updated_at)`

export function buildPeriodCondition(period: { readonly from: Date; readonly until: Date }): SQL {
  return sql`((${PRIORITY_RANK} = 0) or (nfe_documents.issued_at >= ${period.from.toISOString()}::timestamptz and nfe_documents.issued_at < ${period.until.toISOString()}::timestamptz) or ((${IS_DELIVERED} or ${IS_RETURNED}) and ${CLOSED_AT} >= ${period.from.toISOString()}::timestamptz and ${CLOSED_AT} < ${period.until.toISOString()}::timestamptz))`
}

export function buildLateCondition(now: Date): SQL {
  return sql`((${IS_IN_TRANSIT} and trip_stops.estimated_arrival_at < ${now.toISOString()}::timestamptz) or (${IS_DELIVERED} and trip_documents.delivered_at is not null and trip_stops.estimated_arrival_at is not null and trip_documents.delivered_at > trip_stops.estimated_arrival_at))`
}

export function buildStatusCondition(status: string, now: Date): SQL | undefined {
  if (status === 'delivered') return IS_DELIVERED
  if (status === 'returned') return IS_RETURNED
  if (status === 'transit') return IS_IN_TRANSIT
  if (status === 'separating') return IS_WAITING
  if (status === 'late') return buildLateCondition(now)
  return undefined
}

/** Cópia da `buildNumberRangeCondition` da API (o contrato de paridade compara o texto do cast). */
export function buildNumberRangeCondition(
  numberFrom: number | undefined,
  numberTo: number | undefined,
): SQL | undefined {
  if (numberFrom === undefined && numberTo === undefined) return undefined
  const value = sql`(case when nfe_documents.number ~ '^[0-9]{1,9}$' then nfe_documents.number::integer end)`
  const present = [
    numberFrom === undefined ? undefined : sql`${value} >= ${numberFrom}`,
    numberTo === undefined ? undefined : sql`${value} <= ${numberTo}`,
  ].filter((condition): condition is SQL => condition !== undefined)
  return sql.join(present, sql` and `)
}

export function buildSearchCondition(term: string): SQL | undefined {
  const trimmed = term.trim()
  if (trimmed === '') return undefined
  const escaped = trimmed.replace(/[\\%_]/gu, (character) => `\\${character}`)
  const like = `%${escaped}%`
  return sql`(nfe_documents.number like ${`${escaped}%`} or proof_recipient.legal_name ilike ${like} or proof_recipient.trade_name ilike ${like} or (select a.city from nfe_addresses a where a.company_id = proof_recipient.company_id and a.participant_id = proof_recipient.id order by a.created_at, a.id limit 1) ilike ${like})`
}
