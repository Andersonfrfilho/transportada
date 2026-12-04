/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7 (RF-B1): tempo médio por etapa da ocorrência, por tipo, só com dado que já existe — aberta
 * (`trip_document_occurrences.created_at`), resposta da contratante (primeira mensagem de entrada da conversa com ela), resposta entregue ao motorista (primeiro
 * `resolved` causado por retorno da contratante), tratativa decidida (`decided_at`) e primeira resolução (menor `seq`
 * de `resolved`, nunca `created_at`). Uma passada no banco: o subselect calcula os minutos de cada etapa por
 * ocorrência e o agrupamento por tipo faz a média; etapa sem as duas pontas fica nula e não entra na amostra, mas
 * continua listada com 0 amostras. Entra a ocorrência de tipo ativo, sem tratativa ou com tratativa visível ao portal (a fronteira da listagem); aberta é a que o andamento não deu como resolvida, com a idade até agora.
 */
import { and, asc, eq, gte, lt, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { cargoArrivalDocuments } from '../../database/cargo-arrival-document.schema.js'
import {
  companyOccurrenceTypes,
  tripDocumentOccurrences,
  tripDocuments,
  tripOccurrenceCases,
} from '../../database/trip.schema.js'
import {
  OCCURRENCE_STAGES,
  type ContractorOccurrenceStages,
  type ContractorOccurrenceTimingSummary,
  type ContractorOccurrenceStageTiming,
  type ContractorOccurrenceTypeTiming,
} from '../application/contractor-delivery-timing.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import type { ContractorScopeDatabase as Database } from './contractor-delivery-scope.support.js'
import {
  OCCURRENCE_DOCUMENT,
  VISIBLE_OR_WITHOUT_CASE,
  buildScopeCondition,
} from './contractor-occurrence.query.js'
import {
  DELIVERED_TO_DRIVER_AT,
  FIRST_CONTRACTOR_REPLY_AT,
  FIRST_RESOLVED_AT,
  IS_OCCURRENCE_RESOLVED,
  WAS_SENT_TO_CONTRACTOR,
} from './contractor-occurrence-stamps.support.js'

const OCCURRENCE_OPENED_AT = tripDocumentOccurrences.createdAt
/** Minutos entre as pontas; nulo quando falta uma ou a ordem está invertida (relógio, baixa retroativa). */
function minutesBetween(end: SQL): SQL<number | null> {
  return sql<
    number | null
  >`(case when ${end} is not null and ${end} >= ${OCCURRENCE_OPENED_AT} then extract(epoch from (${end} - ${OCCURRENCE_OPENED_AT})) / 60.0 end)`
}

/** Minutos desde o registro até `now`, só da ocorrência sem nenhuma resolução. */
function openAgeMinutes(now: Date): SQL<number | null> {
  return sql<
    number | null
  >`(case when not ${IS_OCCURRENCE_RESOLVED} then extract(epoch from (${now.toISOString()}::timestamptz - ${OCCURRENCE_OPENED_AT})) / 60.0 end)`
}

export async function summarizeContractorOccurrenceStages(
  database: Database,
  input: {
    readonly companyId: string
    /** Relógio injetável: o instante absoluto é o mesmo em qualquer fuso; o padrão é agora. */
    readonly now?: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  },
): Promise<ContractorOccurrenceStages> {
  const perOccurrence = database
    .select({
      decision: minutesBetween(sql`${tripOccurrenceCases.decidedAt}`).as('decision_minutes'),
      deliveredToDriver: minutesBetween(DELIVERED_TO_DRIVER_AT).as('delivered_to_driver_minutes'),
      firstResponse: minutesBetween(FIRST_CONTRACTOR_REPLY_AT).as('first_response_minutes'),
      sentToContractor: sql<boolean>`${WAS_SENT_TO_CONTRACTOR}`.as('sent_to_contractor'),
      hasCase: sql<boolean>`(${tripOccurrenceCases.occurrenceId} is not null)`.as('has_case'),
      openAge: openAgeMinutes(input.now ?? new Date()).as('open_age_minutes'),
      resolution: minutesBetween(FIRST_RESOLVED_AT).as('resolution_minutes'),
      typeName: companyOccurrenceTypes.name,
    })
    .from(tripDocumentOccurrences)
    .innerJoin(
      companyOccurrenceTypes,
      and(
        eq(companyOccurrenceTypes.companyId, tripDocumentOccurrences.companyId),
        eq(companyOccurrenceTypes.id, tripDocumentOccurrences.occurrenceTypeId),
        // Só tipos ativos aparecem no portal (decisão do dono, 04/12/2026): desativar o tipo o tira de lista, resumo e conversa.
        eq(companyOccurrenceTypes.active, true),
      ),
    )
    .leftJoin(
      tripOccurrenceCases,
      and(
        eq(tripOccurrenceCases.companyId, tripDocumentOccurrences.companyId),
        eq(tripOccurrenceCases.occurrenceId, tripDocumentOccurrences.id),
      ),
    )
    .leftJoin(
      tripDocuments,
      and(
        eq(tripDocuments.companyId, tripDocumentOccurrences.companyId),
        eq(tripDocuments.id, tripDocumentOccurrences.tripDocumentId),
      ),
    )
    .leftJoin(
      cargoArrivalDocuments,
      and(
        eq(cargoArrivalDocuments.companyId, tripDocumentOccurrences.companyId),
        eq(cargoArrivalDocuments.id, tripDocumentOccurrences.cargoArrivalDocumentId),
      ),
    )
    .where(
      and(
        eq(tripDocumentOccurrences.companyId, input.companyId),
        VISIBLE_OR_WITHOUT_CASE,
        gte(OCCURRENCE_OPENED_AT, input.period.from),
        lt(OCCURRENCE_OPENED_AT, input.period.until),
        buildScopeCondition(database, input.scope, OCCURRENCE_DOCUMENT),
      ),
    )
    .as('occurrence_stage_minutes')

  const aggregates = {
    contractorSentCount:
      sql<number>`count(*) filter (where ${perOccurrence.sentToContractor})`.mapWith(Number),
    decisionAverage: sql<string | null>`avg(${perOccurrence.decision})`,
    decisionSamples: sql<number>`count(${perOccurrence.decision})`.mapWith(Number),
    deliveredToDriverAverage: sql<string | null>`avg(${perOccurrence.deliveredToDriver})`,
    deliveredToDriverSamples: sql<number>`count(${perOccurrence.deliveredToDriver})`.mapWith(
      Number,
    ),
    firstResponseAverage: sql<string | null>`avg(${perOccurrence.firstResponse})`,
    firstResponseSamples: sql<number>`count(${perOccurrence.firstResponse})`.mapWith(Number),
    hasCase: sql<boolean>`coalesce(bool_or(${perOccurrence.hasCase}), false)`,
    openAverageAge: sql<string | null>`avg(${perOccurrence.openAge})`,
    openCount: sql<number>`count(${perOccurrence.openAge})`.mapWith(Number),
    resolutionAverage: sql<string | null>`avg(${perOccurrence.resolution})`,
    resolutionSamples: sql<number>`count(${perOccurrence.resolution})`.mapWith(Number),
  }
  const [rows, [overall]] = await Promise.all([
    database
      .select({ ...aggregates, typeName: perOccurrence.typeName })
      .from(perOccurrence)
      .groupBy(perOccurrence.typeName)
      .orderBy(asc(perOccurrence.typeName)),
    database.select(aggregates).from(perOccurrence),
  ])

  return {
    overall: toTimingSummary(overall as AggregatedRow),
    types: rows.map(toTypeTiming),
  }
}

type AggregatedRow = Readonly<Record<string, unknown>> & {
  readonly contractorSentCount: number
  readonly hasCase: boolean
  readonly openAverageAge: string | null
  readonly openCount: number
  readonly typeName?: string
}

function toTimingSummary(row: AggregatedRow): ContractorOccurrenceTimingSummary {
  return {
    contractorSentCount: row.contractorSentCount,
    openAverageAgeMinutes: roundedOrNull(row.openAverageAge),
    openCount: row.openCount,
    stages: OCCURRENCE_STAGES.map((stage) => toStageTiming(row, stage)),
  }
}

function toTypeTiming(row: AggregatedRow): ContractorOccurrenceTypeTiming {
  return { ...toTimingSummary(row), hasCase: row.hasCase, typeName: row.typeName ?? '' }
}

function toStageTiming(
  row: AggregatedRow,
  stage: (typeof OCCURRENCE_STAGES)[number],
): ContractorOccurrenceStageTiming {
  const samples = Number(row[`${stage}Samples`] ?? 0)
  const average = row[`${stage}Average`]

  return {
    averageMinutes: samples === 0 ? null : roundedOrNull(average),
    samples,
    stage,
  }
}

function roundedOrNull(value: unknown): number | null {
  return value === null || value === undefined ? null : Math.round(Number(value))
}
