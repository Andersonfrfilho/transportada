/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B1: os clientes atendidos do contratante, com os dias desde o último pedido. Mesma base de recorte do
 * relatório (`withContractorScope`, sem período para ver o histórico inteiro) e o mesmo critério de "parado" da
 * `listStoppedRecipients`: o cliente com pedido e a última nota emitida há mais de N dias. O período pedido só
 * limita as entregas e o valor entregue mostrados, nunca quem aparece.
 */
import { and, asc, desc, inArray, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { geocodedAddresses } from '../../database/geocoding.schema.js'
import { nfeDocuments } from '../../database/nfe.schema.js'
import { tripStops } from '../../database/trip.schema.js'
import type {
  ContractorServedRecipientRow,
  ContractorServedRecipients,
  ListContractorServedRecipientsFilter,
} from '../application/contractor-recommendation.types.js'
import type { ContractorServedRecipientSortKey } from '../domain/contractor-recommendation.policy.js'
import { escapeLike } from '../../trips/infrastructure/trip-report-document-filters.query.js'
import {
  CITY,
  CITY_TEXT,
  MS_PER_DAY,
  RECIPIENT,
  recipient,
  toNumber,
  withRecipient,
} from './contractor-delivery-breakdown.query.js'
import { IS_DELIVERED } from './contractor-delivery-stage.support.js'
import {
  DELIVERED,
  countWhere,
  sumValueWhere,
  withContractorScope,
  type ContractorScopeDatabase as Database,
  type ContractorScopeInput,
} from './contractor-delivery-scope.support.js'

export type ListServedRecipientsInput = ContractorScopeInput & {
  readonly filter: ListContractorServedRecipientsFilter
  readonly inactiveDays: number
  readonly now: Date
  readonly period: NonNullable<ContractorScopeInput['period']>
}

const LAST_ORDER = sql`max(${nfeDocuments.issuedAt})`
const LAST_DELIVERED = sql`max(${DELIVERED}) filter (where ${IS_DELIVERED})`
const LAST_STOP_ADDRESS_KEY = sql<
  string | null
>`(array_agg(${tripStops.addressKey} order by ${DELIVERED} desc nulls last) filter (where ${IS_DELIVERED} and ${tripStops.addressKey} is not null))[1]`

function toIso(value: unknown): string | null {
  return value === null || value === undefined ? null : new Date(String(value)).toISOString()
}

function inPeriod(input: ListServedRecipientsInput): SQL {
  return sql`(${IS_DELIVERED} and ${DELIVERED} >= ${input.period.from.toISOString()}::timestamptz and ${DELIVERED} < ${input.period.until.toISOString()}::timestamptz)`
}

/** A busca olha nome, fantasia, cidade e o documento só dentro do recorte do próprio contratante. */
function searchCondition(search: string | undefined): SQL | undefined {
  if (search === undefined) return undefined
  const like = `%${escapeLike(search)}%`
  const digits = search.replace(/\D/gu, '')
  const byDocument = digits === '' ? sql`` : sql` or ${RECIPIENT.key} like ${`%${digits}%`}`

  return sql`(max(${recipient.legalName}) ilike ${like} or max(${recipient.tradeName}) ilike ${like} or max(${CITY_TEXT}) ilike ${like}${byDocument})`
}

export async function listServedRecipients(
  database: Database,
  input: ListServedRecipientsInput,
): Promise<ContractorServedRecipients> {
  const scope: ContractorScopeInput = { ...input, period: undefined }
  const threshold = new Date(input.now.getTime() - input.inactiveDays * MS_PER_DAY)
  const inactive = sql`${LAST_ORDER} < ${threshold.toISOString()}::timestamptz`
  const delivered = countWhere(inPeriod(input))
  const deliveredValue = sumValueWhere(inPeriod(input))
  const having = and(
    sql`${RECIPIENT.key} <> ''`,
    input.filter.onlyInactive ? inactive : undefined,
    searchCondition(input.filter.search),
  )
  const sortExpressions: Readonly<Record<ContractorServedRecipientSortKey, SQL>> = {
    city: CITY.label,
    delivered,
    deliveredValue: sql`(${deliveredValue})::numeric`,
    label: RECIPIENT.label,
    lastDeliveredAt: LAST_DELIVERED,
    lastOrderAt: LAST_ORDER,
  }
  const direction = input.filter.direction === 'asc' ? asc : desc
  const grouped = withRecipient(
    withContractorScope(
      database
        .select({
          city: CITY.label,
          delivered,
          deliveredValue,
          label: RECIPIENT.label,
          lastDeliveredAt: sql<string | null>`${LAST_DELIVERED}`.mapWith(toIso),
          lastOrderAt: sql<string | null>`${LAST_ORDER}`.mapWith(toIso),
          lastStopAddressKey: LAST_STOP_ADDRESS_KEY,
        })
        .from(nfeDocuments)
        .$dynamic(),
      database,
      scope,
    ),
  )
    .groupBy(RECIPIENT.key)
    .having(having ?? sql`true`)
  const countable = withRecipient(
    withContractorScope(
      database.select({ key: RECIPIENT.key }).from(nfeDocuments).$dynamic(),
      database,
      scope,
    ),
  )
    .groupBy(RECIPIENT.key)
    .having(having ?? sql`true`)
    .as('served_recipients')
  const [groups, [counted]] = await Promise.all([
    grouped
      .orderBy(sql`${direction(sortExpressions[input.filter.sort])} nulls last`, asc(RECIPIENT.key))
      .limit(input.filter.perPage)
      .offset((input.filter.page - 1) * input.filter.perPage),
    database.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(countable),
  ])
  const pins = await readPins(
    database,
    groups.flatMap((group) =>
      group.lastStopAddressKey === null ? [] : [group.lastStopAddressKey],
    ),
  )

  return {
    inactiveDays: input.inactiveDays,
    page: input.filter.page,
    perPage: input.filter.perPage,
    rows: groups.flatMap((group): ContractorServedRecipientRow[] => {
      if (group.lastOrderAt === null) return []
      const lastOrderTime = Date.parse(group.lastOrderAt)

      return [
        {
          city: group.city,
          daysSinceLastOrder: Math.floor((input.now.getTime() - lastOrderTime) / MS_PER_DAY),
          delivered: toNumber(group.delivered),
          deliveredValue: group.deliveredValue,
          isInactive: lastOrderTime < threshold.getTime(),
          label: group.label,
          lastDeliveredAt: group.lastDeliveredAt,
          lastOrderAt: group.lastOrderAt,
          pin:
            group.lastStopAddressKey === null ? null : (pins.get(group.lastStopAddressKey) ?? null),
        },
      ]
    }),
    total: counted?.total ?? 0,
  }
}

async function readPins(
  database: Database,
  addressKeys: readonly string[],
): Promise<ReadonlyMap<string, { readonly latitude: number; readonly longitude: number }>> {
  if (addressKeys.length === 0) return new Map()
  const rows = await database
    .select({
      addressKey: geocodedAddresses.addressKey,
      latitude: geocodedAddresses.latitude,
      longitude: geocodedAddresses.longitude,
    })
    .from(geocodedAddresses)
    .where(inArray(geocodedAddresses.addressKey, [...addressKeys]))

  return new Map(
    rows.map((row) => [
      row.addressKey,
      { latitude: Number(row.latitude), longitude: Number(row.longitude) },
    ]),
  )
}
