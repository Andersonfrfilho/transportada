/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import { nfeAddresses, nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { fleetVehicles } from '../../database/fleet.schema.js'
import { geocodedAddresses } from '../../database/geocoding.schema.js'
import { tripDocuments, tripStops, trips } from '../../database/trip.schema.js'
import type {
  ContractorDelivery,
  ContractorDeliveryLastEvent,
  ContractorDeliveryPosition,
} from '../application/contractor-portal.types.js'
import type { AssistantNoteReference } from '../domain/assistant/assistant.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import { resolveContractorVehicleCategory } from '../domain/contractor-vehicle-category.policy.js'
import { ARRIVAL_TO_DELIVERY_MINUTES } from './contractor-recipient-dwell.query.js'
import { buildAssistantCityCondition } from './contractor-assistant-city.support.js'
import {
  PRIORITY_RANK,
  buildDeliverySearchCondition,
  buildPeriodCondition,
  buildStatusCondition,
} from './contractor-delivery-stage.support.js'
import type { ContractorDeliveryStatusFilter } from './contractor-delivery-stage.support.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

/**
 * Último evento da viagem com coordenada (saída, chegada, entrega, devolução, ocorrência): é a
 * posição conhecida da carga sem depender do rastro ao vivo. `jsonb` porque a lista usa
 * `select distinct` e `json` não tem igualdade.
 */
const LAST_EVENT_POSITION = sql<{
  at: string
  kind: string
  latitude: string
  longitude: string
} | null>`(select jsonb_build_object('at', coalesce(e.occurred_at, e.created_at), 'kind', e.kind, 'latitude', e.latitude::text, 'longitude', e.longitude::text) from trip_stop_events e join trip_stops s on s.company_id = e.company_id and s.id = e.stop_id where s.company_id = ${trips.companyId} and s.trip_id = ${trips.id} and e.latitude is not null and e.longitude is not null and e.kind <> 'departure_cancelled' order by coalesce(e.occurred_at, e.created_at) desc limit 1)`

/**
 * Os dois papéis que fazem a nota ser "do contratante": ele despachou ou ele recebe. Restringir ao
 * destinatário deixaria de fora a indústria que contrata o frete para entregar na loja do cliente
 * dela — que é o caso mais comum da carteira.
 */
export const CONTRACTOR_ROLES = ['emitter', 'recipient'] as const

/**
 * ADR-0050 §4: o servidor decide o que é do cliente. Esta query **não recebe filtro de documento** —
 * ela recebe o escopo, que só `resolveContractorScope` produz a partir do vínculo da conta.
 */
export async function listContractorDeliveries(
  database: Database,
  input: {
    readonly companyId: string
    readonly limit: number
    readonly scope: ContractorScope
  },
): Promise<readonly ContractorDelivery[]> {
  const rows = await readDeliveryRows(database, { ...input, order: [desc(nfeDocuments.issuedAt)] })

  return dedupe(rows).map(toContractorDelivery)
}

/**
 * Lista priorizada e paginada por cursor: em andamento, depois aguardando, depois entregues e
 * devolvidas; dentro de cada grupo, a emissão mais recente primeiro. Só entra a nota do período.
 */
export async function listContractorDeliveryPage(
  database: Database,
  input: {
    readonly after: ContractorDeliveryPosition | undefined
    readonly companyId: string
    readonly limit: number
    readonly now: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
    readonly search?: string | undefined
    readonly status?: ContractorDeliveryStatusFilter | undefined
    /** Spec 354 T4.2: a cidade/UF do destinatário, pela chave sem acento (o assistente). */
    readonly destination?: { readonly name: string; readonly state: string } | undefined
    /** Spec 354 T4.2: só a previsão da parada dentro do intervalo ("o que chega hoje"). */
    readonly estimatedArrival?: ContractorDeliveryPeriod | undefined
  },
): Promise<{
  readonly deliveries: readonly ContractorDelivery[]
  readonly last: ContractorDeliveryPosition | undefined
}> {
  const rows = await readDeliveryRows(database, {
    companyId: input.companyId,
    limit: input.limit + 1,
    order: [asc(PRIORITY_RANK), desc(nfeDocuments.issuedAt), desc(nfeDocuments.accessKey)],
    scope: input.scope,
    search: input.search,
    where: [
      buildPeriodCondition(input.period),
      ...(input.status === undefined ? [] : [buildStatusCondition(input.status, input.now)]),
      ...(input.after === undefined ? [] : [buildAfterCondition(input.after)]),
      ...(input.destination === undefined ? [] : [buildAssistantCityCondition(input.destination)]),
      ...(input.estimatedArrival === undefined
        ? []
        : [buildEstimatedArrivalCondition(input.estimatedArrival)]),
    ],
  })
  const unique = dedupe(rows)
  const page = unique.slice(0, input.limit)
  const lastRow = page.at(-1)
  const hasMore = rows.length > input.limit

  return {
    deliveries: page.map(toContractorDelivery),
    last:
      hasMore && lastRow !== undefined
        ? {
            accessKey: lastRow.accessKey,
            issuedAt: lastRow.issuedAt.toISOString(),
            rank: lastRow.priorityRank,
          }
        : undefined,
  }
}

function buildEstimatedArrivalCondition(period: ContractorDeliveryPeriod): SQL {
  const condition = and(
    gte(tripStops.estimatedArrivalAt, period.from),
    lt(tripStops.estimatedArrivalAt, period.until),
  )
  if (condition === undefined) throw new Error('estimated arrival condition is always defined')
  return condition
}

/** Maior número da NF-e (9 dígitos) e da série (3): a busca compara todas as formas com zeros à esquerda. */
const NOTE_NUMBER_DIGITS = 9
const NOTE_SERIES_DIGITS = 3

/** "48213" → "48213", "048213", … "000048213": igualdade exata que usa índice, sem `ltrim` na coluna. */
function withLeadingZeros(value: string, digits: number): readonly string[] {
  const bare = value.replace(/^0+(?=\d)/u, '')
  return Array.from(
    { length: Math.max(digits - bare.length + 1, 1) },
    (_, zeros) => `${'0'.repeat(zeros)}${bare}`,
  )
}

function buildNoteCondition(note: AssistantNoteReference): SQL {
  if (note.kind === 'access_key') return eq(nfeDocuments.accessKey, note.accessKey)
  const number = inArray(nfeDocuments.number, [
    ...withLeadingZeros(note.number, NOTE_NUMBER_DIGITS),
  ])
  if (note.series === null) return number
  const condition = and(
    number,
    inArray(nfeDocuments.series, [...withLeadingZeros(note.series, NOTE_SERIES_DIGITS)]),
  )
  if (condition === undefined) throw new Error('note condition is always defined')
  return condition
}

/**
 * Spec 354 T4.2 (A2): a nota pelo número (série opcional) ou pela chave, no recorte **inteiro** — sem o teto de 100
 * da lista, que deixava a nota antiga de fora. O recorte é o mesmo `readDeliveryRows` da lista (no SQL, nunca
 * depois); nota de outro contratante simplesmente não volta, igual à que não existe.
 */
export async function findContractorDeliveriesByNumber(
  database: Database,
  input: {
    readonly companyId: string
    readonly limit: number
    readonly note: AssistantNoteReference
    readonly scope: ContractorScope
  },
): Promise<readonly ContractorDelivery[]> {
  const rows = await readDeliveryRows(database, {
    companyId: input.companyId,
    // Folga para a nota repetida por mais de um endereço do destinatário, que `dedupe` junta.
    limit: input.limit * 2,
    order: [desc(nfeDocuments.issuedAt), desc(nfeDocuments.accessKey)],
    scope: input.scope,
    where: [buildNoteCondition(input.note)],
  })

  return dedupe(rows).slice(0, input.limit).map(toContractorDelivery)
}

function buildAfterCondition(after: ContractorDeliveryPosition): SQL {
  const issuedAt = sql`${after.issuedAt}::timestamptz`

  return sql`(${PRIORITY_RANK} > ${after.rank} or (${PRIORITY_RANK} = ${after.rank} and (${nfeDocuments.issuedAt} < ${issuedAt} or (${nfeDocuments.issuedAt} = ${issuedAt} and ${nfeDocuments.accessKey} < ${after.accessKey}))))`
}

async function readDeliveryRows(
  database: Database,
  input: {
    readonly companyId: string
    readonly limit: number
    readonly order: readonly SQL[]
    readonly scope: ContractorScope
    readonly search?: string | undefined
    readonly where?: readonly SQL[]
  },
) {
  /** Spec 348 D17: o destinatário da nota (nome e cidade/UF), sem endereço completo. */
  const recipient = alias(nfeParticipants, 'delivery_recipient')
  const search = buildDeliverySearchCondition({
    recipientCity: sql`${nfeAddresses.city}`,
    recipientLegalName: recipient.legalName,
    recipientTradeName: recipient.tradeName,
    term: input.search ?? '',
  })
  const searchCondition: readonly SQL[] = search === undefined ? [] : [search]

  const rows = await database
    .selectDistinct({
      accessKey: nfeDocuments.accessKey,
      arrivalToDeliveryMinutes: ARRIVAL_TO_DELIVERY_MINUTES.as('arrival_to_delivery_minutes'),
      arrivedAt: tripStops.arrivedAt,
      deliveredAt: tripDocuments.deliveredAt,
      destinationLatitude: geocodedAddresses.latitude,
      destinationLongitude: geocodedAddresses.longitude,
      documentId: nfeDocuments.id,
      estimatedArrivalAt: tripStops.estimatedArrivalAt,
      lastEvent: LAST_EVENT_POSITION,
      loadedAt: tripDocuments.loadedAt,
      totalValue: nfeDocuments.totalValue,
      issuedAt: nfeDocuments.issuedAt,
      number: nfeDocuments.number,
      returnReason: tripDocuments.returnReason,
      separatedAt: tripDocuments.separatedAt,
      separationStatus: tripDocuments.separationStatus,
      series: nfeDocuments.series,
      tripStatus: trips.status,
      tripTrailerVehicleId: trips.trailerVehicleId,
      vehicleType: fleetVehicles.vehicleType,
      recipientLegalName: recipient.legalName,
      recipientTradeName: recipient.tradeName,
      destinationCity: nfeAddresses.city,
      destinationState: nfeAddresses.state,
      priorityRank: PRIORITY_RANK.mapWith(Number),
    })
    .from(nfeDocuments)
    .innerJoin(
      nfeParticipants,
      and(
        eq(nfeParticipants.companyId, nfeDocuments.companyId),
        eq(nfeParticipants.documentId, nfeDocuments.id),
        inArray(nfeParticipants.role, [...CONTRACTOR_ROLES]),
        inArray(nfeParticipants.taxId, [...input.scope.taxIds]),
      ),
    )
    /**
     * O vínculo com a viagem é `left`: a nota importada que ainda não entrou em viagem nenhuma é
     * exatamente a que o contratante quer ver como "recebida, ainda não saiu". `inner` a esconderia
     * até o dia do carregamento, e o portal responderia "não temos essa nota" para uma nota que a
     * transportadora tem.
     */
    .leftJoin(
      tripDocuments,
      and(
        eq(tripDocuments.companyId, nfeDocuments.companyId),
        eq(tripDocuments.nfeDocumentId, nfeDocuments.id),
        // Nota desvinculada volta a ser nota sem viagem, não nota entregue por aquela.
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
    .leftJoin(
      fleetVehicles,
      and(eq(fleetVehicles.companyId, trips.companyId), eq(fleetVehicles.id, trips.vehicleId)),
    )
    .leftJoin(geocodedAddresses, eq(geocodedAddresses.addressKey, tripStops.addressKey))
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
        // Um endereço só, o mais antigo: o limite da lista não pode gastar vaga com duplicata.
        eq(
          nfeAddresses.id,
          sql`(select a.id from nfe_addresses a where a.company_id = ${recipient.companyId} and a.participant_id = ${recipient.id} order by a.created_at, a.id limit 1)`,
        ),
      ),
    )
    .where(
      and(eq(nfeDocuments.companyId, input.companyId), ...(input.where ?? []), ...searchCondition),
    )
    .orderBy(...input.order)
    .limit(input.limit)

  return rows
}

type DeliveryRow = Awaited<ReturnType<typeof readDeliveryRows>>[number]

function dedupe(rows: readonly DeliveryRow[]): readonly DeliveryRow[] {
  const seen = new Set<string>()

  return rows.filter((row) => {
    // Uma nota com mais de um endereço no destinatário não pode virar duas linhas na lista.
    if (seen.has(row.documentId)) return false
    seen.add(row.documentId)
    return true
  })
}

function toContractorDelivery(row: DeliveryRow): ContractorDelivery {
  return {
    accessKey: row.accessKey,
    arrivalToDeliveryMinutes: row.arrivalToDeliveryMinutes ?? null,
    arrivedAt: row.arrivedAt?.toISOString() ?? null,
    destinationCity: row.destinationCity?.trim() || null,
    destinationState: row.destinationState?.trim() || null,
    recipientName: (row.recipientLegalName ?? row.recipientTradeName)?.trim() || null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    documentId: row.documentId,
    destinationPoint:
      row.destinationLatitude === null || row.destinationLongitude === null
        ? null
        : { latitude: row.destinationLatitude, longitude: row.destinationLongitude },
    estimatedArrivalAt: row.estimatedArrivalAt?.toISOString() ?? null,
    issuedAt: row.issuedAt.toISOString(),
    lastEvent: toLastEvent(row.lastEvent),
    loadedAt: row.loadedAt?.toISOString() ?? null,
    totalValue: row.totalValue,
    number: row.number,
    returnReason: row.returnReason ?? null,
    separatedAt: row.separatedAt?.toISOString() ?? null,
    separationStatus: row.separationStatus ?? null,
    series: row.series,
    tripStatus: row.tripStatus ?? null,
    vehicleCategory: resolveContractorVehicleCategory({
      hasTrailer: row.tripTrailerVehicleId !== null,
      vehicleType: row.vehicleType ?? null,
    }),
  }
}

function toLastEvent(value: unknown): ContractorDeliveryLastEvent | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const { at, kind, latitude, longitude } = record
  if (typeof latitude !== 'string' || typeof longitude !== 'string' || typeof kind !== 'string') {
    return null
  }
  const occurredAt = typeof at === 'string' ? new Date(at) : null

  return {
    kind,
    latitude,
    longitude,
    occurredAt:
      occurredAt === null || Number.isNaN(occurredAt.getTime()) ? null : occurredAt.toISOString(),
  }
}

/**
 * Spec 063 T006: a parada que a nota do contratante ocupa, resolvida **pela chave de acesso** — o
 * portal nomeia a nota que é dele, e o servidor descobre a parada. Assim a rota de agendamento
 * também não recebe id interno nenhum.
 *
 * `null` quando a chave não é de nota dele, não existe, ou a nota ainda não entrou em viagem: as
 * três respondem igual, porque distinguir "não é sua" de "não existe" já é informação.
 */
export async function findScheduleTargetByAccessKey(
  database: Database,
  input: {
    readonly accessKey: string
    readonly companyId: string
    readonly scope: ContractorScope
  },
): Promise<{ readonly stopId: string | null; readonly tripId: string } | null> {
  const [row] = await database
    .select({ stopId: tripDocuments.stopId, tripId: tripDocuments.tripId })
    .from(nfeDocuments)
    .innerJoin(
      nfeParticipants,
      and(
        eq(nfeParticipants.companyId, nfeDocuments.companyId),
        eq(nfeParticipants.documentId, nfeDocuments.id),
        inArray(nfeParticipants.role, [...CONTRACTOR_ROLES]),
        inArray(nfeParticipants.taxId, [...input.scope.taxIds]),
      ),
    )
    .innerJoin(
      tripDocuments,
      and(
        eq(tripDocuments.companyId, nfeDocuments.companyId),
        eq(tripDocuments.nfeDocumentId, nfeDocuments.id),
        isNull(tripDocuments.releasedAt),
      ),
    )
    .where(
      and(eq(nfeDocuments.companyId, input.companyId), eq(nfeDocuments.accessKey, input.accessKey)),
    )
    .limit(1)

  if (row === undefined) return null

  /**
   * ⚠️ `stopId` pode ser nulo: a parada é **derivada** da nota (`reconcileStopOnLink`), e a nota
   * recém-vinculada existe na viagem antes de a parada nascer. Quem precisa da parada — o
   * agendamento — recusa o nulo; quem precisa só da viagem — o rastro ao vivo — segue.
   */
  return { stopId: row.stopId, tripId: row.tripId }
}
