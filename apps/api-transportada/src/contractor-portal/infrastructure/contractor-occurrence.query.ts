/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 164 T9: a fronteira de visibilidade do portal (D5) é desta consulta, não de tela — `inner
 * join` com `trip_occurrence_cases` filtrado por `CONTRACTOR_VISIBLE_CASE_STATUSES`, e o recorte do
 * contratante é `exists` sobre `nfe_participants`, nunca `innerJoin` + `distinct`: a nota casa duas
 * vezes quando emitente e destinatário estão no mesmo escopo, e um `distinct` sobre isso faz o
 * `limit` mentir (a página perde uma linha real para cada nota assim).
 *
 * Projeção enumerada campo a campo (correção do `architect`): nenhuma coluna interna
 * (`actor_user_id`, `channel`, `trip_id`, `stop_id`, `trip_document_id`, `occurrence_type_id`,
 * `redelivery_policy`/`redelivery_application`, `decided_by_user_id`, histórico de eventos) sai
 * daqui — ver o rodapé do `plan.md` da spec 164.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, count, desc, eq, exists, gte, inArray, lt, sql } from 'drizzle-orm'
import type { AnyColumn, SQLWrapper } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import { cargoArrivalDocuments } from '../../database/cargo-arrival-document.schema.js'
import { contractorPortalBindings } from '../../database/client-portal.schema.js'
import { contractors } from '../../database/delivery-client.schema.js'
import { userCompanyMemberships } from '../../database/identity.schema.js'
import { nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import {
  companyOccurrenceTypes,
  tripDocumentOccurrences,
  tripDocuments,
  tripOccurrenceCases,
} from '../../database/trip.schema.js'
import type {
  TripOccurrenceCaseDecisionKind,
  TripOccurrenceCaseStatus,
} from '../../database/trip.schema.js'
import { CONTRACTOR_VISIBLE_CASE_STATUSES } from '../../trips/domain/occurrence-case.policy.js'
import { resolveOccurrenceItems } from '../../trips/infrastructure/occurrence-items.support.js'
import type { OccurrenceItemView } from '../../trips/infrastructure/occurrence-items.support.js'
import { resolveContractorScope } from '../domain/contractor-scope.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import { occurrenceNfeDocumentId } from './contractor-occurrence-document.support.js'
import {
  DELIVERED_TO_DRIVER_ISO,
  FIRST_CONTRACTOR_REPLY_ISO,
  FIRST_RESOLVED_ISO,
  IS_OCCURRENCE_RESOLVED,
} from './contractor-occurrence-stamps.support.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const CONTRACTOR_ROLES = ['emitter', 'recipient'] as const

/** A NF-e da ocorrência nas leituras de cima: pela nota da viagem ou pela da chegada (spec 237). */
const OCCURRENCE_NFE_DOCUMENT_ID = occurrenceNfeDocumentId({
  arrivalDocument: cargoArrivalDocuments,
  tripDocument: tripDocuments,
})
export const OCCURRENCE_DOCUMENT = {
  companyId: tripDocumentOccurrences.companyId,
  nfeDocumentId: OCCURRENCE_NFE_DOCUMENT_ID,
}

/** Spec 164 RF13: o item apontado — código e descrição vêm da nota, quantidade/unidade da marcação. */
/** O mesmo item do detalhe do escritório (spec 183 T207): um formato, um leitor. */
export type ContractorOccurrenceItem = OccurrenceItemView

export type ContractorOccurrenceListItem = {
  /** `none`: ocorrência sem tratativa — o portal só consulta, não há o que decidir. */
  readonly caseStatus: TripOccurrenceCaseStatus | 'none'
  readonly decidedAt: string | null
  readonly decisionKind: TripOccurrenceCaseDecisionKind | null
  /** Spec 354 T6.7b: carimbos das etapas desta ocorrência (nulos enquanto a etapa não aconteceu). */
  readonly deliveredToDriverAt: string | null
  readonly firstResponseAt: string | null
  /** Lista vazia é a nota inteira (RF13) — nunca "sem item". */
  readonly items: readonly ContractorOccurrenceItem[]
  readonly nfeAccessKey: string
  readonly nfeNumber: string
  readonly nfeSeries: string
  readonly note: string
  readonly occurrenceId: string
  readonly occurrenceTypeName: string
  readonly openedAt: string
  readonly resolvedAt: string | null
  readonly stage: string
}

export type ContractorOccurrenceDetail = ContractorOccurrenceListItem & {
  readonly caseId: string
  readonly caseStatus: TripOccurrenceCaseStatus
  readonly decisionNote: string
}

/**
 * Decisão do dono (04/12/2026): o portal mostra toda ocorrência da nota, com ou sem tratativa. A tratativa só esconde
 * a ocorrência quando está numa fase interna (`recorded`, `under_review`…): sem tratativa não há o que esconder.
 */
export const VISIBLE_OR_WITHOUT_CASE = sql<boolean>`(${tripOccurrenceCases.id} is null or ${inArray(tripOccurrenceCases.status, [...CONTRACTOR_VISIBLE_CASE_STATUSES])})`

/**
 * A mesma condição de escopo que `listContractorDeliveries` usa — a nota é do contratante quando ele
 * emitiu ou recebe. Spec 237: a NF-e chega pela nota da viagem ou pela da chegada, por isso expressão.
 */
export function buildScopeCondition(
  database: Pick<Database, 'select'>,
  scope: ContractorScope,
  documents: { readonly companyId: SQLWrapper; readonly nfeDocumentId: SQLWrapper },
) {
  return exists(
    database
      .select({ one: nfeParticipants.id })
      .from(nfeParticipants)
      .where(
        and(
          eq(nfeParticipants.companyId, documents.companyId),
          eq(nfeParticipants.documentId, documents.nfeDocumentId),
          inArray(nfeParticipants.role, [...CONTRACTOR_ROLES]),
          inArray(nfeParticipants.taxId, [...scope.taxIds]),
        ),
      ),
  )
}

const visibleOccurrence = alias(tripDocumentOccurrences, 'contractor_visible_occurrence')
const visibleCase = alias(tripOccurrenceCases, 'contractor_visible_case')
const visibleType = alias(companyOccurrenceTypes, 'contractor_visible_type')
const visibleTripDocument = alias(tripDocuments, 'contractor_visible_document')
const visibleArrivalDocument = alias(cargoArrivalDocuments, 'contractor_visible_arrival_document')
/** A nota da ocorrência visível, da viagem ou da chegada (spec 237), na empresa da ocorrência. */
const visibleDocument = {
  companyId: visibleOccurrence.companyId,
  nfeDocumentId: occurrenceNfeDocumentId({
    arrivalDocument: visibleArrivalDocument,
    tripDocument: visibleTripDocument,
  }),
}

/**
 * Spec 183 T651: a fronteira desta listagem — ocorrência de nota, tratativa visível (D5) e nota do
 * recorte — como condição sobre a ocorrência de **outra** consulta. A conversa do portal filtra por
 * aqui, e não repete a regra: a tratativa continua sendo assunto só deste módulo (D4 da 183, que um
 * contrato por texto de fonte cobra da conversa). Tabelas com apelido próprio, para não colidir com
 * as da consulta de fora.
 */
export function buildContractorVisibleOccurrenceCondition(
  database: Pick<Database, 'select'>,
  input: {
    readonly companyId: AnyColumn
    readonly occurrenceId: AnyColumn
    readonly scope: ContractorScope
  },
) {
  return exists(
    database
      .select({ one: visibleOccurrence.id })
      .from(visibleOccurrence)
      .leftJoin(
        visibleCase,
        and(
          eq(visibleCase.companyId, visibleOccurrence.companyId),
          eq(visibleCase.occurrenceId, visibleOccurrence.id),
        ),
      )
      .innerJoin(
        visibleType,
        and(
          eq(visibleType.companyId, visibleOccurrence.companyId),
          eq(visibleType.id, visibleOccurrence.occurrenceTypeId),
          eq(visibleType.active, true),
        ),
      )
      .leftJoin(
        visibleTripDocument,
        and(
          eq(visibleTripDocument.companyId, visibleOccurrence.companyId),
          eq(visibleTripDocument.id, visibleOccurrence.tripDocumentId),
        ),
      )
      .leftJoin(
        visibleArrivalDocument,
        and(
          eq(visibleArrivalDocument.companyId, visibleOccurrence.companyId),
          eq(visibleArrivalDocument.id, visibleOccurrence.cargoArrivalDocumentId),
        ),
      )
      .where(
        and(
          eq(visibleOccurrence.companyId, input.companyId),
          eq(visibleOccurrence.id, input.occurrenceId),
          sql`(${visibleCase.id} is null or ${inArray(visibleCase.status, [...CONTRACTOR_VISIBLE_CASE_STATUSES])})`,
          buildScopeCondition(database, input.scope, visibleDocument),
        ),
      ),
  )
}

/**
 * Spec 183 T654 (RF21, D9): quem lê esta ocorrência pelo portal. A contratante é o emitente da nota
 * (T203); a ocorrência tem de estar visível ao portal pela mesma fronteira da listagem, com o recorte
 * dessa contratante; e as contas são as ligadas a ela por `contractor_portal_bindings` com vínculo
 * ativo. `null` quando o portal não mostra a ocorrência a ninguém — lista vazia quando mostraria, mas
 * ninguém tem conta.
 */
export async function findContractorPortalAudience(
  database: Pick<Database, 'select'>,
  input: { readonly companyId: string; readonly occurrenceId: string },
): Promise<{ readonly contractorId: string; readonly userIds: readonly string[] } | null> {
  const [emitter] = await database
    .select({ contractorId: contractors.id, taxId: contractors.taxId })
    .from(tripDocumentOccurrences)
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
    .innerJoin(
      nfeParticipants,
      and(
        eq(nfeParticipants.companyId, tripDocumentOccurrences.companyId),
        eq(nfeParticipants.documentId, OCCURRENCE_NFE_DOCUMENT_ID),
        eq(nfeParticipants.role, 'emitter'),
      ),
    )
    .innerJoin(
      contractors,
      and(
        eq(contractors.companyId, nfeParticipants.companyId),
        eq(contractors.taxId, nfeParticipants.taxId),
      ),
    )
    .where(
      and(
        eq(tripDocumentOccurrences.companyId, input.companyId),
        eq(tripDocumentOccurrences.id, input.occurrenceId),
      ),
    )
    .limit(1)
  if (emitter === undefined || emitter.taxId.trim() === '') return null

  const scope = resolveContractorScope([emitter])
  const [visible] = await database
    .select({ id: tripDocumentOccurrences.id })
    .from(tripDocumentOccurrences)
    .where(
      and(
        eq(tripDocumentOccurrences.companyId, input.companyId),
        eq(tripDocumentOccurrences.id, input.occurrenceId),
        buildContractorVisibleOccurrenceCondition(database, {
          companyId: tripDocumentOccurrences.companyId,
          occurrenceId: tripDocumentOccurrences.id,
          scope,
        }),
      ),
    )
    .limit(1)
  if (visible === undefined) return null

  const accounts = await database
    .select({ userId: userCompanyMemberships.userId })
    .from(contractorPortalBindings)
    .innerJoin(
      userCompanyMemberships,
      and(
        eq(userCompanyMemberships.companyId, contractorPortalBindings.companyId),
        eq(userCompanyMemberships.id, contractorPortalBindings.membershipId),
        eq(userCompanyMemberships.status, 'active'),
      ),
    )
    .where(
      and(
        eq(contractorPortalBindings.companyId, input.companyId),
        eq(contractorPortalBindings.contractorId, emitter.contractorId),
      ),
    )
  return {
    contractorId: emitter.contractorId,
    userIds: [...new Set(accounts.map((account) => account.userId))],
  }
}

/** Quantas ocorrências visíveis ao portal, abertas no período, o andamento não deu como resolvidas — a mesma fronteira da listagem. */
export async function countContractorOpenOccurrences(
  database: Database,
  input: {
    readonly companyId: string
    readonly from: Date
    readonly scope: ContractorScope
    readonly until: Date
  },
): Promise<number> {
  const [row] = await database
    .select({ total: count() })
    .from(tripDocumentOccurrences)
    .innerJoin(
      companyOccurrenceTypes,
      and(
        eq(companyOccurrenceTypes.companyId, tripDocumentOccurrences.companyId),
        eq(companyOccurrenceTypes.id, tripDocumentOccurrences.occurrenceTypeId),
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
        gte(tripDocumentOccurrences.createdAt, input.from),
        lt(tripDocumentOccurrences.createdAt, input.until),
        sql`not ${IS_OCCURRENCE_RESOLVED}`,
        buildScopeCondition(database, input.scope, OCCURRENCE_DOCUMENT),
      ),
    )

  return row?.total ?? 0
}

/**
 * Ocorrências das notas do contratante abertas no período, por tipo: quantas houve e quantas estão
 * resolvidas (último evento do andamento, spec 266, é `resolved`). Conta toda ocorrência da nota dele
 * — com ou sem tratativa —, decisão do dono em 03/12/2026 para o relatório do portal.
 */
export async function summarizeContractorOccurrencesByType(
  database: Database,
  input: {
    readonly companyId: string
    readonly from: Date
    readonly scope: ContractorScope
    readonly until: Date
  },
): Promise<readonly ContractorOccurrenceTypeCount[]> {
  const lastEvent = sql`(select r.kind, r.created_at from trip_occurrence_resolution_events r where r.company_id = ${tripDocumentOccurrences.companyId} and r.document_occurrence_id = ${tripDocumentOccurrences.id} order by r.seq desc limit 1)`
  const resolved = IS_OCCURRENCE_RESOLVED
  const resolvedAt = sql`(select last.created_at from ${lastEvent} last where last.kind = 'resolved')`
  const rows = await database
    .select({
      averageResolutionHours: sql<
        string | null
      >`avg(extract(epoch from (${resolvedAt} - ${tripDocumentOccurrences.createdAt})) / 3600) filter (where ${resolved})`,
      resolved: sql<number>`count(*) filter (where ${resolved})`.mapWith(Number),
      total: count(),
      totalValue: sql<string>`coalesce(sum(${nfeDocuments.totalValue}), 0)::text`,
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
    .leftJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, tripDocumentOccurrences.companyId),
        eq(nfeDocuments.id, OCCURRENCE_NFE_DOCUMENT_ID),
      ),
    )
    .where(
      and(
        eq(tripDocumentOccurrences.companyId, input.companyId),
        VISIBLE_OR_WITHOUT_CASE,
        gte(tripDocumentOccurrences.createdAt, input.from),
        lt(tripDocumentOccurrences.createdAt, input.until),
        buildScopeCondition(database, input.scope, OCCURRENCE_DOCUMENT),
      ),
    )
    .groupBy(companyOccurrenceTypes.name)
    .orderBy(desc(count()), companyOccurrenceTypes.name)

  return rows.map((row) => ({
    averageResolutionHours:
      row.averageResolutionHours === null ? null : Number(row.averageResolutionHours),
    resolved: row.resolved,
    total: row.total,
    totalValue: row.totalValue,
    typeName: row.typeName,
  }))
}

export type ContractorOccurrenceTypeCount = {
  readonly averageResolutionHours: number | null
  readonly resolved: number
  readonly total: number
  /** Soma, em decimal texto, do valor das notas das ocorrências do tipo (uma parcela por ocorrência). */
  readonly totalValue: string
  readonly typeName: string
}

export async function listContractorOccurrences(
  database: Database,
  input: {
    readonly companyId: string
    readonly limit: number
    /** Spec 354 T4.2: só destas notas (ids vindos da busca recortada); o recorte abaixo vale do mesmo jeito. */
    readonly nfeDocumentIds?: readonly string[] | undefined
    /** Spec 354 T6.15: o tipo e o período escolhidos no resumo — as mesmas ocorrências que o bloco por tipo conta. */
    readonly period?: { readonly from: Date; readonly until: Date } | undefined
    readonly scope: ContractorScope
    readonly typeName?: string | undefined
  },
): Promise<readonly ContractorOccurrenceListItem[]> {
  const rows = await database
    .select({
      caseStatus: tripOccurrenceCases.status,
      decidedAt: tripOccurrenceCases.decidedAt,
      decisionKind: tripOccurrenceCases.decisionKind,
      deliveredToDriverAt: DELIVERED_TO_DRIVER_ISO,
      firstResponseAt: FIRST_CONTRACTOR_REPLY_ISO,
      nfeAccessKey: nfeDocuments.accessKey,
      nfeDocumentId: nfeDocuments.id,
      nfeNumber: nfeDocuments.number,
      nfeSeries: nfeDocuments.series,
      note: tripDocumentOccurrences.note,
      occurrenceId: tripDocumentOccurrences.id,
      occurrenceTypeName: companyOccurrenceTypes.name,
      openedAt:
        sql<Date>`coalesce(${tripOccurrenceCases.openedAt}, ${tripDocumentOccurrences.createdAt})`.mapWith(
          tripDocumentOccurrences.createdAt,
        ),
      productCode: tripDocumentOccurrences.productCode,
      resolvedAt: FIRST_RESOLVED_ISO,
      stage: tripDocumentOccurrences.stage,
    })
    .from(tripDocumentOccurrences)
    .leftJoin(
      tripOccurrenceCases,
      and(
        eq(tripOccurrenceCases.companyId, tripDocumentOccurrences.companyId),
        eq(tripOccurrenceCases.occurrenceId, tripDocumentOccurrences.id),
      ),
    )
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
    .innerJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, tripDocumentOccurrences.companyId),
        eq(nfeDocuments.id, OCCURRENCE_NFE_DOCUMENT_ID),
      ),
    )
    .where(
      and(
        eq(tripDocumentOccurrences.companyId, input.companyId),
        VISIBLE_OR_WITHOUT_CASE,
        buildScopeCondition(database, input.scope, OCCURRENCE_DOCUMENT),
        input.nfeDocumentIds === undefined
          ? undefined
          : inArray(nfeDocuments.id, [...input.nfeDocumentIds]),
        input.typeName === undefined ? undefined : eq(companyOccurrenceTypes.name, input.typeName),
        input.period === undefined
          ? undefined
          : and(
              gte(tripDocumentOccurrences.createdAt, input.period.from),
              lt(tripDocumentOccurrences.createdAt, input.period.until),
            ),
      ),
    )
    .orderBy(
      desc(sql`coalesce(${tripOccurrenceCases.openedAt}, ${tripDocumentOccurrences.createdAt})`),
    )
    .limit(input.limit)

  const itemsByOccurrence = await resolveOccurrenceItems(database, {
    companyId: input.companyId,
    rows,
  })

  return rows.map((row) => ({
    caseStatus: row.caseStatus ?? ('none' as const),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionKind: row.decisionKind,
    deliveredToDriverAt: row.deliveredToDriverAt,
    firstResponseAt: row.firstResponseAt,
    items: itemsByOccurrence.get(row.occurrenceId) ?? [],
    nfeAccessKey: row.nfeAccessKey,
    nfeNumber: row.nfeNumber,
    nfeSeries: row.nfeSeries,
    note: row.note,
    occurrenceId: row.occurrenceId,
    occurrenceTypeName: row.occurrenceTypeName,
    openedAt: row.openedAt.toISOString(),
    resolvedAt: row.resolvedAt,
    stage: row.stage,
  }))
}

/**
 * A mesma fronteira da listagem, para **um** id — usada pelo caso de uso (T10) antes de qualquer
 * leitura e antes da decisão. `null` cobre os três casos por igual: ocorrência de outra empresa,
 * ocorrência sem tratativa visível ao contratante, e ocorrência que não é dele — distinguir um do
 * outro já seria informação (correção 3 do `architect`).
 */
export async function findContractorOccurrenceDetail(
  database: Database,
  input: {
    readonly companyId: string
    readonly occurrenceId: string
    readonly scope: ContractorScope
  },
): Promise<ContractorOccurrenceDetail | null> {
  const [row] = await database
    .select({
      caseId: tripOccurrenceCases.id,
      caseStatus: tripOccurrenceCases.status,
      decidedAt: tripOccurrenceCases.decidedAt,
      decisionKind: tripOccurrenceCases.decisionKind,
      decisionNote: tripOccurrenceCases.decisionNote,
      deliveredToDriverAt: DELIVERED_TO_DRIVER_ISO,
      firstResponseAt: FIRST_CONTRACTOR_REPLY_ISO,
      nfeAccessKey: nfeDocuments.accessKey,
      nfeDocumentId: nfeDocuments.id,
      nfeNumber: nfeDocuments.number,
      nfeSeries: nfeDocuments.series,
      note: tripDocumentOccurrences.note,
      occurrenceId: tripDocumentOccurrences.id,
      occurrenceTypeName: companyOccurrenceTypes.name,
      openedAt: tripOccurrenceCases.openedAt,
      productCode: tripDocumentOccurrences.productCode,
      resolvedAt: FIRST_RESOLVED_ISO,
      stage: tripDocumentOccurrences.stage,
    })
    .from(tripDocumentOccurrences)
    .innerJoin(
      tripOccurrenceCases,
      and(
        eq(tripOccurrenceCases.companyId, tripDocumentOccurrences.companyId),
        eq(tripOccurrenceCases.occurrenceId, tripDocumentOccurrences.id),
        inArray(tripOccurrenceCases.status, [...CONTRACTOR_VISIBLE_CASE_STATUSES]),
      ),
    )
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
    .innerJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, tripDocumentOccurrences.companyId),
        eq(nfeDocuments.id, OCCURRENCE_NFE_DOCUMENT_ID),
      ),
    )
    .where(
      and(
        eq(tripDocumentOccurrences.companyId, input.companyId),
        eq(tripDocumentOccurrences.id, input.occurrenceId),
        buildScopeCondition(database, input.scope, OCCURRENCE_DOCUMENT),
      ),
    )
    .limit(1)

  if (row === undefined) return null

  const itemsByOccurrence = await resolveOccurrenceItems(database, {
    companyId: input.companyId,
    rows: [row],
  })

  return {
    caseId: row.caseId,
    caseStatus: row.caseStatus,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionKind: row.decisionKind,
    decisionNote: row.decisionNote,
    deliveredToDriverAt: row.deliveredToDriverAt,
    firstResponseAt: row.firstResponseAt,
    items: itemsByOccurrence.get(row.occurrenceId) ?? [],
    nfeAccessKey: row.nfeAccessKey,
    nfeNumber: row.nfeNumber,
    nfeSeries: row.nfeSeries,
    note: row.note,
    occurrenceId: row.occurrenceId,
    occurrenceTypeName: row.occurrenceTypeName,
    openedAt: row.openedAt.toISOString(),
    resolvedAt: row.resolvedAt,
    stage: row.stage,
  }
}
