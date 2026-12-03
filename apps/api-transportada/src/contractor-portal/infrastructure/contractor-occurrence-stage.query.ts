/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7 (RF-B1): tempo médio por etapa da ocorrência, por tipo, só com dado que já existe — aberta
 * (`trip_document_occurrences.created_at`), primeira resposta do escritório (primeira mensagem de saída não
 * automática da conversa com a contratante), tratativa decidida (`decided_at`) e primeira resolução (menor `seq`
 * de `resolved`, nunca `created_at`). Uma passada no banco: o subselect calcula os minutos de cada etapa por
 * ocorrência e o agrupamento por tipo faz a média; etapa sem as duas pontas fica nula e não entra na amostra.
 */
import { and, asc, eq, gte, lt, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { cargoArrivalDocuments } from '../../database/cargo-arrival-document.schema.js'
import {
  occurrenceConversationMessages,
  occurrenceConversations,
  tripOccurrenceResolutionEvents,
} from '../../database/occurrence-conversation.schema.js'
import {
  companyOccurrenceTypes,
  tripDocumentOccurrences,
  tripDocuments,
  tripOccurrenceCases,
} from '../../database/trip.schema.js'
import {
  OCCURRENCE_STAGES,
  type ContractorOccurrenceStageRow,
  type ContractorOccurrenceStages,
  type OccurrenceStage,
} from '../application/contractor-delivery-timing.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import type { ContractorScopeDatabase as Database } from './contractor-delivery-scope.support.js'
import { OCCURRENCE_DOCUMENT, buildScopeCondition } from './contractor-occurrence.query.js'

const OCCURRENCE_OPENED_AT = tripDocumentOccurrences.createdAt
/** A conversa com a contratante é a que ela enxerga; a do motorista é interna e não conta como resposta. */
const CONTRACTOR_PARTICIPANT = 'contractor'

const FIRST_OFFICE_REPLY_AT = sql<Date | null>`(select min(m.created_at) from ${occurrenceConversationMessages} m inner join ${occurrenceConversations} c on c.company_id = m.company_id and c.id = m.conversation_id where c.company_id = ${tripDocumentOccurrences.companyId} and c.occurrence_kind = 'document' and c.occurrence_id = ${tripDocumentOccurrences.id} and c.participant = ${CONTRACTOR_PARTICIPANT} and m.direction = 'outbound' and m.automatic = false)`

const FIRST_RESOLVED_AT = sql<Date | null>`(select r.created_at from ${tripOccurrenceResolutionEvents} r where r.company_id = ${tripDocumentOccurrences.companyId} and r.document_occurrence_id = ${tripDocumentOccurrences.id} and r.kind = 'resolved' order by r.seq asc limit 1)`

/** Minutos entre as pontas; nulo quando falta uma ou a ordem está invertida (relógio, baixa retroativa). */
function minutesBetween(end: SQL): SQL<number | null> {
  return sql<
    number | null
  >`(case when ${end} is not null and ${end} >= ${OCCURRENCE_OPENED_AT} then extract(epoch from (${end} - ${OCCURRENCE_OPENED_AT})) / 60.0 end)`
}

export async function summarizeContractorOccurrenceStages(
  database: Database,
  input: {
    readonly companyId: string
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  },
): Promise<ContractorOccurrenceStages> {
  const perOccurrence = database
    .select({
      decision: minutesBetween(sql`${tripOccurrenceCases.decidedAt}`).as('decision_minutes'),
      firstResponse: minutesBetween(FIRST_OFFICE_REPLY_AT).as('first_response_minutes'),
      resolution: minutesBetween(FIRST_RESOLVED_AT).as('resolution_minutes'),
      typeName: companyOccurrenceTypes.name,
    })
    .from(tripDocumentOccurrences)
    .innerJoin(
      companyOccurrenceTypes,
      and(
        eq(companyOccurrenceTypes.companyId, tripDocumentOccurrences.companyId),
        eq(companyOccurrenceTypes.id, tripDocumentOccurrences.occurrenceTypeId),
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
        gte(OCCURRENCE_OPENED_AT, input.period.from),
        lt(OCCURRENCE_OPENED_AT, input.period.until),
        buildScopeCondition(database, input.scope, OCCURRENCE_DOCUMENT),
      ),
    )
    .as('occurrence_stage_minutes')

  const rows = await database
    .select({
      decisionAverage: sql<string | null>`avg(${perOccurrence.decision})`,
      decisionSamples: sql<number>`count(${perOccurrence.decision})`.mapWith(Number),
      firstResponseAverage: sql<string | null>`avg(${perOccurrence.firstResponse})`,
      firstResponseSamples: sql<number>`count(${perOccurrence.firstResponse})`.mapWith(Number),
      resolutionAverage: sql<string | null>`avg(${perOccurrence.resolution})`,
      resolutionSamples: sql<number>`count(${perOccurrence.resolution})`.mapWith(Number),
      typeName: perOccurrence.typeName,
    })
    .from(perOccurrence)
    .groupBy(perOccurrence.typeName)
    .orderBy(asc(perOccurrence.typeName))

  return {
    rows: rows.flatMap((row) => OCCURRENCE_STAGES.flatMap((stage) => toStageRow(row, stage))),
  }
}

function toStageRow(
  row: Readonly<Record<string, unknown>> & { readonly typeName: string },
  stage: OccurrenceStage,
): readonly ContractorOccurrenceStageRow[] {
  const samples = Number(row[`${stage}Samples`] ?? 0)
  const average = row[`${stage}Average`]
  if (samples === 0 || average === null || average === undefined) return []

  return [
    {
      averageMinutes: Math.round(Number(average)),
      samples,
      stage,
      typeName: row.typeName,
    },
  ]
}
