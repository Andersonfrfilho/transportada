/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.8 (RF-B2): quanto o motorista fica em cada cliente — da chegada (`arrived`, da parada) à baixa
 * (`delivered`, da nota), os dois no momento `deliveredMomentSql` (hora corrigida do toque). Sobre a base única de
 * recorte e período; cada nota pega a última baixa e a última chegada que não passa dela (laterais sobre o índice
 * `trip_stop_events_company_stop_created_at_idx`). Par sem chegada, sem baixa ou com baixa antes da chegada não
 * entra; par gravado junto (`recorded_together`, ADR-0113) fica fora da conta e é contado à parte.
 */
import { and, desc, eq, sql } from 'drizzle-orm'
import type { PgSelect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'

import { deliveredMomentSql } from '../../database/delivered-moment.support.js'
import { nfeDocuments } from '../../database/nfe.schema.js'
import { tripDocuments, tripStopEvents, tripStops } from '../../database/trip.schema.js'
import type {
  ContractorRecipientDwell,
  ContractorRecipientDwellRow,
} from '../application/contractor-delivery-timing.types.js'
import { CONTRACTOR_BREAKDOWN_ROW_LIMIT } from '../domain/contractor-delivery-breakdown.policy.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import {
  CITY_TEXT,
  RECIPIENT_GROUP,
  recipient,
  toNumber,
  withRecipient,
} from './contractor-delivery-breakdown.query.js'
import {
  withContractorScope,
  type ContractorScopeDatabase as Database,
} from './contractor-delivery-scope.support.js'

export const ONE_HOUR_MINUTES = 60

const EVENT_MOMENT = deliveredMomentSql(tripStopEvents)

/** As lateriais ficam dentro de uma função: cada chamada monta subselects próprios (apelido por consulta). */
function buildDwellSource(database: Database) {
  const deliveredEvent = database
    .select({ moment: EVENT_MOMENT.as('moment'), together: tripStopEvents.recordedTogether })
    .from(tripStopEvents)
    .where(
      and(
        eq(tripStopEvents.companyId, tripDocuments.companyId),
        eq(tripStopEvents.stopId, tripStops.id),
        eq(tripStopEvents.tripDocumentId, tripDocuments.id),
        eq(tripStopEvents.kind, 'delivered'),
      ),
    )
    .orderBy(desc(EVENT_MOMENT))
    .limit(1)
    .as('dwell_delivered_event')
  const arrivedEvent = database
    .select({ moment: EVENT_MOMENT.as('moment'), together: tripStopEvents.recordedTogether })
    .from(tripStopEvents)
    .where(
      and(
        eq(tripStopEvents.companyId, tripStops.companyId),
        eq(tripStopEvents.stopId, tripStops.id),
        eq(tripStopEvents.kind, 'arrived'),
        // Só a chegada que não passa da baixa: baixa antes da chegada fica sem par e sai da conta.
        sql`${EVENT_MOMENT} <= ${deliveredEvent.moment}`,
      ),
    )
    .orderBy(desc(EVENT_MOMENT))
    .limit(1)
    .as('dwell_arrived_event')

  return { arrivedEvent, deliveredEvent }
}

type DwellSource = ReturnType<typeof buildDwellSource>

/**
 * O "cheguei → entreguei" de uma nota, em minutos, como expressão escalar para a lista de entregas: o mesmo par de
 * eventos e a mesma regra da base por nota acima (última baixa; última chegada que não passa dela; par gravado
 * junto, ou sem par, fica nulo). A planilha e o Resumo, assim, nunca divergem.
 */
export const ARRIVAL_TO_DELIVERY_MINUTES = sql<
  number | null
>`(select case when not (d.together or a.together) then extract(epoch from (d.moment - a.moment)) / 60.0 end
  from (
    select ${EVENT_MOMENT} as moment, ${tripStopEvents.recordedTogether} as together
    from ${tripStopEvents}
    where ${tripStopEvents.companyId} = ${tripDocuments.companyId}
      and ${tripStopEvents.stopId} = ${tripStops.id}
      and ${tripStopEvents.tripDocumentId} = ${tripDocuments.id}
      and ${tripStopEvents.kind} = 'delivered'
    order by ${EVENT_MOMENT} desc
    limit 1
  ) d
  cross join lateral (
    select ${EVENT_MOMENT} as moment, ${tripStopEvents.recordedTogether} as together
    from ${tripStopEvents}
    where ${tripStopEvents.companyId} = ${tripStops.companyId}
      and ${tripStopEvents.stopId} = ${tripStops.id}
      and ${tripStopEvents.kind} = 'arrived'
      and ${EVENT_MOMENT} <= d.moment
    order by ${EVENT_MOMENT} desc
    limit 1
  ) a)`.mapWith((value: unknown) => (value === null || value === undefined ? null : Number(value)))

function withStopEvents<T extends PgSelect>(query: T, source: DwellSource): T {
  const joined = query
    .leftJoinLateral(source.deliveredEvent, sql`true`)
    .leftJoinLateral(source.arrivedEvent, sql`true`)

  return joined as unknown as T
}

function buildPerNoteQuery(
  database: Database,
  input: {
    readonly companyId: string
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  },
  groupKey: SQL<string> = RECIPIENT_GROUP.key,
) {
  const source = buildDwellSource(database)
  const hasBoth = sql`(${source.deliveredEvent.moment} is not null and ${source.arrivedEvent.moment} is not null)`
  const together = sql`(${hasBoth} and (${source.deliveredEvent.together} or ${source.arrivedEvent.together}))`
  const base = database
    .select({
      isTogether: together.mapWith(Boolean).as('is_together'),
      key: groupKey.as('recipient_key'),
      label: sql<
        string | null
      >`nullif(coalesce(nullif(btrim(${recipient.legalName}), ''), nullif(btrim(${recipient.tradeName}), '')), '')`.as(
        'recipient_label',
      ),
      minutes: sql<
        number | null
      >`(case when ${hasBoth} and not ${together} then extract(epoch from (${source.deliveredEvent.moment} - ${source.arrivedEvent.moment})) / 60.0 end)`.as(
        'dwell_minutes',
      ),
    })
    .from(nfeDocuments)
    .$dynamic()

  return withStopEvents(withRecipient(withContractorScope(base, database, input)), source).as(
    'recipient_dwell_per_note',
  )
}

type DwellInput = Parameters<typeof buildPerNoteQuery>[1]

export async function summarizeContractorRecipientDwell(
  database: Database,
  input: DwellInput,
): Promise<ContractorRecipientDwell> {
  const perNote = buildPerNoteQuery(database, input)
  const [groups, [totals]] = await Promise.all([
    database
      .select({
        averageMinutes: sql<string>`avg(${perNote.minutes})`,
        deliveries: sql<number>`count(${perNote.minutes})`.mapWith(Number),
        label: sql<string | null>`max(${perNote.label})`,
        medianMinutes: sql<string>`percentile_cont(0.5) within group (order by ${perNote.minutes})`,
        overOneHour:
          sql<number>`count(${perNote.minutes}) filter (where ${perNote.minutes} > ${ONE_HOUR_MINUTES})`.mapWith(
            Number,
          ),
      })
      .from(perNote)
      .groupBy(perNote.key)
      .having(sql`count(${perNote.minutes}) > 0`)
      .orderBy(
        sql`percentile_cont(0.5) within group (order by ${perNote.minutes}) desc`,
        perNote.key,
      )
      .limit(CONTRACTOR_BREAKDOWN_ROW_LIMIT),
    database
      .select({
        recipientTotal:
          sql<number>`count(distinct ${perNote.key}) filter (where ${perNote.minutes} is not null)`.mapWith(
            Number,
          ),
        recordedTogether: sql<number>`count(*) filter (where ${perNote.isTogether})`.mapWith(
          Number,
        ),
      })
      .from(perNote),
  ])

  return {
    recipientTotal: toNumber(totals?.recipientTotal),
    recordedTogether: toNumber(totals?.recordedTogether),
    rows: groups.map(toDwellRow),
  }
}

function toDwellRow(row: {
  readonly averageMinutes: string
  readonly deliveries: number
  readonly label: string | null
  readonly medianMinutes: string
  readonly overOneHour: number
}): ContractorRecipientDwellRow {
  return {
    averageMinutes: Math.round(Number(row.averageMinutes)),
    deliveries: row.deliveries,
    label: row.label,
    medianMinutes: Math.round(Number(row.medianMinutes)),
    overOneHour: row.overOneHour,
  }
}

/**
 * A média geral do "cheguei → entreguei" no mesmo critério da tabela "Tempo no cliente" (mesma base por
 * nota: chegada e baixa pelos eventos, par gravado junto fora da conta), para o bloco "Tempo médio por
 * etapa" e a tabela nunca divergirem.
 */
export async function summarizeContractorArrivalToDelivery(
  database: Database,
  input: DwellInput,
): Promise<{ readonly hours: number | null; readonly samples: number }> {
  const perNote = buildPerNoteQuery(database, input)
  const [row] = await database
    .select({
      averageMinutes: sql<string | null>`avg(${perNote.minutes})`,
      samples: sql<number>`count(${perNote.minutes})`.mapWith(Number),
    })
    .from(perNote)
  const samples = toNumber(row?.samples)
  if (samples === 0 || row?.averageMinutes === null || row?.averageMinutes === undefined) {
    return { hours: null, samples: 0 }
  }

  return { hours: Number(row.averageMinutes) / ONE_HOUR_MINUTES, samples }
}

/**
 * O "cheguei → entreguei" por cidade, na mesma base por nota do "Tempo no cliente" (a tabela por cidade e a por cliente
 * não divergem). A chave é o texto da cidade/UF do cadastro (`CITY_TEXT`); devolve soma de minutos e amostras para
 * a linha "Outros" sair do total, não de média de médias.
 */
export async function summarizeArrivalToDeliveryByCity(
  database: Database,
  input: DwellInput,
): Promise<ReadonlyMap<string, { readonly minutes: number; readonly samples: number }>> {
  const perNote = buildPerNoteQuery(database, input, CITY_TEXT)
  const rows = await database
    .select({
      key: perNote.key,
      minutes: sql<string | null>`sum(${perNote.minutes})`,
      samples: sql<number>`count(${perNote.minutes})`.mapWith(Number),
    })
    .from(perNote)
    .groupBy(perNote.key)

  return new Map(
    rows.map((row) => [
      row.key,
      { minutes: Number(row.minutes ?? 0), samples: toNumber(row.samples) },
    ]),
  )
}
