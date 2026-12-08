/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Paridade com `toDeliveryView` do portal (`deliveryStatus.service.ts`): a mesma ordem de decisão —
 * devolvida, entregue, a caminho, em separação, recebida — em SQL, para contar sem carregar linhas.
 * O contrato `delivery-stage-parity.contract.ts` confere os dois lados.
 */
import { and, gte, lt, or, sql } from 'drizzle-orm'
import type { AnyColumn, SQL } from 'drizzle-orm'

import { tripDocuments, tripStops, trips } from '../../database/trip.schema.js'
import { nfeDocuments } from '../../database/nfe.schema.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'

const separation = tripDocuments.separationStatus

export const IS_RETURNED: SQL = sql`coalesce(${separation} = 'returned', false)`
export const IS_DELIVERED: SQL = sql`(not ${IS_RETURNED} and (${tripDocuments.deliveredAt} is not null or coalesce(${separation} = 'delivered', false)))`
export const IS_IN_TRANSIT: SQL = sql`(not ${IS_RETURNED} and not ${IS_DELIVERED} and coalesce(${trips.status} in ('dispatched', 'in_transit'), false))`
export const IS_LOADING: SQL = sql`(not ${IS_RETURNED} and not ${IS_DELIVERED} and not ${IS_IN_TRANSIT} and coalesce(${separation} = 'loaded', false))`
export const IS_WAITING: SQL = sql`(not ${IS_RETURNED} and not ${IS_DELIVERED} and not ${IS_IN_TRANSIT})`

/** 0 = em andamento (a caminho ou carregada), 1 = aguardando, 2 = entregue ou devolvida. */
export const PRIORITY_RANK: SQL<number> = sql<number>`(case when ${IS_IN_TRANSIT} or ${IS_LOADING} then 0 when ${IS_RETURNED} or ${IS_DELIVERED} then 2 else 1 end)`

/** Quando a nota fechou: entrega ou devolução; sem o carimbo, a última mudança do vínculo. */
const CLOSED_AT: SQL = sql`coalesce(${tripDocuments.deliveredAt}, ${tripDocuments.returnedAt}, ${tripDocuments.updatedAt})`

/**
 * Entra no período a nota emitida nele, ou a entregue/devolvida nele. Nota em andamento entra
 * sempre: carga ainda na rua não some por ser antiga. A lista e o resumo usam esta condição única.
 */
export function buildPeriodCondition(period: ContractorDeliveryPeriod): SQL {
  const condition = or(
    sql`(${PRIORITY_RANK} = 0)`,
    and(gte(nfeDocuments.issuedAt, period.from), lt(nfeDocuments.issuedAt, period.until)),
    and(
      sql`(${IS_DELIVERED} or ${IS_RETURNED})`,
      sql`${CLOSED_AT} >= ${period.from.toISOString()}::timestamptz`,
      sql`${CLOSED_AT} < ${period.until.toISOString()}::timestamptz`,
    ),
  )
  if (condition === undefined) throw new Error('period condition is always defined')

  return condition
}

/** Situações que a lista do portal filtra no servidor (a mesma ordem de decisão do resumo). */
export const CONTRACTOR_DELIVERY_STATUS_FILTERS = [
  'delivered',
  'late',
  'returned',
  'separating',
  'transit',
] as const
export type ContractorDeliveryStatusFilter = (typeof CONTRACTOR_DELIVERY_STATUS_FILTERS)[number]

export function isContractorDeliveryStatusFilter(
  value: string,
): value is ContractorDeliveryStatusFilter {
  return (CONTRACTOR_DELIVERY_STATUS_FILTERS as readonly string[]).includes(value)
}

/** Atrasada: a caminho com a previsão vencida, ou entregue depois da previsão — igual ao resumo. */
export function buildLateCondition(now: Date): SQL {
  return sql`((${IS_IN_TRANSIT} and ${tripStops.estimatedArrivalAt} < ${now.toISOString()}::timestamptz) or (${IS_DELIVERED} and ${tripDocuments.deliveredAt} is not null and ${tripStops.estimatedArrivalAt} is not null and ${tripDocuments.deliveredAt} > ${tripStops.estimatedArrivalAt}))`
}

/**
 * Busca do contratante: número da nota (prefixo), nome do destinatário ou cidade dele. `%`, `_` e `\`
 * digitados são literais. `recipientCity` é a expressão da cidade no SELECT de quem chama.
 */
export function buildDeliverySearchCondition(input: {
  readonly recipientCity: SQL
  readonly recipientLegalName: SQL | AnyColumn
  readonly recipientTradeName: SQL | AnyColumn
  readonly term: string
}): SQL | undefined {
  const term = input.term.trim()
  if (term === '') return undefined
  const escaped = term.replace(/[\\%_]/gu, (character) => `\\${character}`)
  const like = `%${escaped}%`
  return sql`(${nfeDocuments.number} like ${`${escaped}%`} or ${input.recipientLegalName} ilike ${like} or ${input.recipientTradeName} ilike ${like} or ${input.recipientCity} ilike ${like})`
}

/**
 * Faixa do número da nota, inclusive nos dois lados. O `case` garante que só número inteiro de até 9
 * dígitos chegue ao cast (o Postgres não promete a ordem do `and`): nota de número fora disso fica de fora.
 */
export function buildNumberRangeCondition(
  numberFrom: number | undefined,
  numberTo: number | undefined,
): SQL | undefined {
  if (numberFrom === undefined && numberTo === undefined) return undefined
  const value = sql`(case when ${nfeDocuments.number} ~ '^[0-9]{1,9}$' then ${nfeDocuments.number}::integer end)`
  return and(
    numberFrom === undefined ? undefined : sql`${value} >= ${numberFrom}`,
    numberTo === undefined ? undefined : sql`${value} <= ${numberTo}`,
  )
}

export function buildStatusCondition(status: ContractorDeliveryStatusFilter, now: Date): SQL {
  if (status === 'delivered') return IS_DELIVERED
  if (status === 'returned') return IS_RETURNED
  if (status === 'transit') return IS_IN_TRANSIT
  if (status === 'separating') return IS_WAITING
  return buildLateCondition(now)
}
