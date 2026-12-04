/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * A base única dos agregados do portal (resumo e recortes do relatório): o recorte do contratante e o período
 * moram aqui, e nenhuma consulta copia a condição.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq, exists, gte, inArray, isNull, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import type { PgSelect } from 'drizzle-orm/pg-core'

import { nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { tripDocuments, tripStops, trips } from '../../database/trip.schema.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import { IS_DELIVERED, buildPeriodCondition } from './contractor-delivery-stage.support.js'
import { CONTRACTOR_ROLES } from './contractor-delivery.query.js'

/** Fuso das datas do relatório: o dia da entrega é o dia no Brasil, não em UTC. */
// Literal fixo (nunca do usuário) inlinado: como parâmetro, o GROUP BY não reconhece a expressão do SELECT.
export const REPORT_TIME_ZONE = sql.raw(`'America/Sao_Paulo'`)

export function countWhere(condition: SQL): SQL<number> {
  return sql<number>`count(distinct ${nfeDocuments.id}) filter (where ${condition})`.mapWith(Number)
}

/** Soma do valor das notas (texto decimal, duas casas); o vínculo ativo é um por nota. */
export function sumValueWhere(condition: SQL): SQL<string> {
  return sql<string>`coalesce(sum(${nfeDocuments.totalValue}) filter (where ${condition}), 0)::numeric(18, 2)::text`
}

/** Etapa medida só nas notas que têm os dois carimbos, na ordem certa. */
export function stageCondition(from: SQL, to: SQL): SQL {
  return sql`(${from} is not null and ${to} is not null and ${to} >= ${from})`
}

/**
 * Etapa medida só onde os dois carimbos diferem: carimbos iguais são a nota que nasceu já no
 * caminhão (ou o evento gravado junto) — a etapa não aconteceu, e contar 0 puxaria a média.
 */
export function strictStageCondition(from: SQL, to: SQL): SQL {
  return sql`(${from} is not null and ${to} is not null and ${to} > ${from})`
}

export const ISSUED = sql`${nfeDocuments.issuedAt}`
export const SEPARATED = sql`${tripDocuments.separatedAt}`
export const LOADED = sql`${tripDocuments.loadedAt}`
export const DELIVERED = sql`${tripDocuments.deliveredAt}`
/** Chegada do motorista à parada (`trip_stops.arrived_at`). */
export const ARRIVED = sql`${tripStops.arrivedAt}`

/** A regra de "no prazo" da 353: entregue com carimbo, previsão da parada e entrega até ela. */
export const WITH_ESTIMATE_CONDITION: SQL = sql`${IS_DELIVERED} and ${DELIVERED} is not null and ${tripStops.estimatedArrivalAt} is not null`
export const ON_TIME_CONDITION: SQL = sql`${WITH_ESTIMATE_CONDITION} and ${DELIVERED} <= ${tripStops.estimatedArrivalAt}`

export type ContractorScopeDatabase = ReturnType<typeof createDrizzleProvider>['db']

/** Sem `period` o recorte pega todo o histórico (só os "pararam de comprar" precisam disso). */
export type ContractorScopeInput = {
  readonly companyId: string
  readonly period: ContractorDeliveryPeriod | undefined
  readonly scope: ContractorScope
  /** Limite inferior da emissão da nota: corta a varredura quando o relatório olha o histórico inteiro. */
  readonly issuedSince?: Date
}

/**
 * O recorte do contratante, igual para contagem, tempos e série diária: vínculo ativo da nota com a
 * viagem e a parada, notas em que o contratante é parte, dentro do período. `exists` no recorte
 * (não `join`): a nota que casa como emitente e como destinatário conta uma vez.
 */
export function withContractorScope<T extends PgSelect>(
  query: T,
  database: ContractorScopeDatabase,
  input: ContractorScopeInput,
): T {
  // As junções não mudam a seleção (ela é explícita), só o tipo interno do construtor.
  const scoped = query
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
        input.period === undefined ? undefined : buildPeriodCondition(input.period),
        input.issuedSince === undefined ? undefined : gte(nfeDocuments.issuedAt, input.issuedSince),
      ),
    )

  return scoped as unknown as T
}
