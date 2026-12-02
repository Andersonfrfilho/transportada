/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import { nfeAddresses, nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { tripDocuments, tripStops, trips } from '../../database/trip.schema.js'
import type {
  ContractorDelivery,
  ContractorDeliveryPosition,
} from '../application/contractor-portal.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import { PRIORITY_RANK, buildPeriodCondition } from './contractor-delivery-stage.support.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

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
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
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
    where: [
      buildPeriodCondition(input.period),
      ...(input.after === undefined ? [] : [buildAfterCondition(input.after)]),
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
    readonly where?: readonly SQL[]
  },
) {
  /** Spec 348 D17: o destinatário da nota (nome e cidade/UF), sem endereço completo. */
  const recipient = alias(nfeParticipants, 'delivery_recipient')

  const rows = await database
    .selectDistinct({
      accessKey: nfeDocuments.accessKey,
      deliveredAt: tripDocuments.deliveredAt,
      documentId: nfeDocuments.id,
      estimatedArrivalAt: tripStops.estimatedArrivalAt,
      issuedAt: nfeDocuments.issuedAt,
      number: nfeDocuments.number,
      returnReason: tripDocuments.returnReason,
      separationStatus: tripDocuments.separationStatus,
      series: nfeDocuments.series,
      tripStatus: trips.status,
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
    .where(and(eq(nfeDocuments.companyId, input.companyId), ...(input.where ?? [])))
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
    destinationCity: row.destinationCity?.trim() || null,
    destinationState: row.destinationState?.trim() || null,
    recipientName: (row.recipientLegalName ?? row.recipientTradeName)?.trim() || null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    documentId: row.documentId,
    estimatedArrivalAt: row.estimatedArrivalAt?.toISOString() ?? null,
    issuedAt: row.issuedAt.toISOString(),
    number: row.number,
    returnReason: row.returnReason ?? null,
    separationStatus: row.separationStatus ?? null,
    series: row.series,
    tripStatus: row.tripStatus ?? null,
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
