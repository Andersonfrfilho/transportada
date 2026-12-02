/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq, exists, inArray, isNull, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { tripDocuments, tripStops, trips } from '../../database/trip.schema.js'
import type { ContractorDeliverySummaryCounts } from '../application/contractor-portal.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import {
  IS_DELIVERED,
  IS_IN_TRANSIT,
  IS_RETURNED,
  IS_WAITING,
  buildPeriodCondition,
} from './contractor-delivery-stage.support.js'
import { CONTRACTOR_ROLES } from './contractor-delivery.query.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

function countWhere(condition: SQL): SQL<number> {
  return sql<number>`count(distinct ${nfeDocuments.id}) filter (where ${condition})`.mapWith(Number)
}

/**
 * Contagem no banco, sobre **todas** as notas do contratante dentro do período — a mesma condição
 * da lista. `exists` no recorte (não `join`): a nota que casa como emitente e como destinatário
 * conta uma vez.
 */
export async function summarizeContractorDeliveries(
  database: Database,
  input: {
    readonly companyId: string
    readonly now: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  },
): Promise<ContractorDeliverySummaryCounts> {
  const [row] = await database
    .select({
      delivered: countWhere(IS_DELIVERED),
      inTransit: countWhere(IS_IN_TRANSIT),
      late: countWhere(
        sql`(${IS_IN_TRANSIT} and ${tripStops.estimatedArrivalAt} < ${input.now.toISOString()}::timestamptz) or (${IS_DELIVERED} and ${tripDocuments.deliveredAt} is not null and ${tripStops.estimatedArrivalAt} is not null and ${tripDocuments.deliveredAt} > ${tripStops.estimatedArrivalAt})`,
      ),
      returned: countWhere(IS_RETURNED),
      total: sql<number>`count(distinct ${nfeDocuments.id})`.mapWith(Number),
      waiting: countWhere(IS_WAITING),
    })
    .from(nfeDocuments)
    .leftJoin(
      tripDocuments,
      and(
        eq(tripDocuments.companyId, nfeDocuments.companyId),
        eq(tripDocuments.nfeDocumentId, nfeDocuments.id),
        isNull(tripDocuments.releasedAt),
      ),
    )
    .leftJoin(
      trips,
      and(eq(trips.companyId, tripDocuments.companyId), eq(trips.id, tripDocuments.tripId)),
    )
    .leftJoin(
      tripStops,
      and(eq(tripStops.companyId, tripDocuments.companyId), eq(tripStops.id, tripDocuments.stopId)),
    )
    .where(
      and(
        eq(nfeDocuments.companyId, input.companyId),
        exists(
          database
            .select({ one: nfeParticipants.id })
            .from(nfeParticipants)
            .where(
              and(
                eq(nfeParticipants.companyId, nfeDocuments.companyId),
                eq(nfeParticipants.documentId, nfeDocuments.id),
                inArray(nfeParticipants.role, [...CONTRACTOR_ROLES]),
                inArray(nfeParticipants.taxId, [...input.scope.taxIds]),
              ),
            ),
        ),
        buildPeriodCondition(input.period),
      ),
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
