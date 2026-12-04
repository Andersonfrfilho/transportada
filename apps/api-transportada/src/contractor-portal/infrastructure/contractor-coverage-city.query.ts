/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B2 / B2-SEG: as cidades por onde a transportadora passa e o contratante ainda não tem cliente. É o único
 * ponto em que o portal lê dado de OUTROS contratantes da empresa, então ele é isolado aqui e fechado:
 *
 * - a seleção final tem quatro colunas (código, cidade, UF e a **faixa**); a contagem de viagens existe só dentro do
 *   `HAVING` e do `CASE`, nunca como coluna;
 * - nenhuma coluna de participante (nome, documento), de nota (valor, número, chave) ou de endereço de rua é lida;
 * - o piso de viagens distintas e o de destinatários distintos (dois) valem no `HAVING`, e as cidades do próprio recorte são subtraídas por código e por nome.
 *
 * O contrato `coverage-city-confidentiality.contract.ts` (e a integração) cobram cada uma dessas linhas.
 */
import { and, eq, gte, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { nfeAddresses, nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { tripDocuments } from '../../database/trip.schema.js'
import type { ContractorCoverageCity } from '../application/contractor-recommendation.types.js'
import {
  CONTRACTOR_COVERAGE_FREQUENCY,
  CONTRACTOR_COVERAGE_MIN_RECIPIENTS,
  CONTRACTOR_COVERAGE_MIN_TRIPS,
  CONTRACTOR_COVERAGE_ROW_LIMIT,
  CONTRACTOR_COVERAGE_WEEKLY_MIN_TRIPS,
  CONTRACTOR_COVERAGE_WINDOW_DAYS,
} from '../domain/contractor-recommendation.policy.js'
import { MS_PER_DAY, withRecipient } from './contractor-delivery-breakdown.query.js'
import { IS_DELIVERED } from './contractor-delivery-stage.support.js'
import {
  withContractorScope,
  type ContractorScopeDatabase as Database,
  type ContractorScopeInput,
} from './contractor-delivery-scope.support.js'

export type ListCoverageCitiesInput = {
  readonly companyId: string
  readonly now: Date
  readonly scope: ContractorScopeInput['scope']
}

type OwnCities = {
  readonly codes: readonly string[]
  /** `cidade/UF` em minúsculas, normalizado pela mesma expressão SQL dos dois lados: rede para endereço sem código IBGE. */
  readonly names: readonly string[]
}

const NORMALIZED_NAME = (city: SQL, state: SQL): SQL =>
  sql`lower(btrim(coalesce(${city}, ''))) || '/' || upper(btrim(coalesce(${state}, '')))`

/** As cidades onde o recorte do contratante já tem destinatário (todo o histórico). */
async function listOwnCities(
  database: Database,
  input: ListCoverageCitiesInput,
): Promise<OwnCities> {
  const rows = (await withRecipient(
    withContractorScope(
      database
        .select({
          cityCode: nfeAddresses.cityCode,
          cityKey: NORMALIZED_NAME(sql`${nfeAddresses.city}`, sql`${nfeAddresses.state}`),
        })
        .from(nfeDocuments)
        .$dynamic(),
      database,
      { companyId: input.companyId, period: undefined, scope: input.scope },
    ),
  ).groupBy(nfeAddresses.cityCode, nfeAddresses.city, nfeAddresses.state)) as readonly {
    readonly cityCode: string | null
    readonly cityKey: string
  }[]

  const codes = new Set<string>()
  const names = new Set<string>()
  for (const row of rows) {
    if (row.cityCode !== null && row.cityCode !== '') codes.add(row.cityCode)
    if (row.cityKey !== '/') names.add(row.cityKey)
  }

  return { codes: [...codes], names: [...names] }
}

/** Meia-noite de Brasília (UTC-3, sem horário de verão): a janela muda uma vez por dia, não a cada minuto. */
function startOfDay(instant: Date): Date {
  const offsetMs = 3 * 60 * 60 * 1000
  const local = new Date(instant.getTime() - offsetMs)
  local.setUTCHours(0, 0, 0, 0)

  return new Date(local.getTime() + offsetMs)
}

function textArray(values: readonly string[]): SQL {
  return values.length === 0
    ? sql`array[]::text[]`
    : sql`array[${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )}]::text[]`
}

export async function listCoverageCities(
  database: Database,
  input: ListCoverageCitiesInput,
): Promise<readonly ContractorCoverageCity[]> {
  const own = await listOwnCities(database, input)
  const today = startOfDay(input.now)
  const windowStart = new Date(today.getTime() - CONTRACTOR_COVERAGE_WINDOW_DAYS * MS_PER_DAY)
  const distinctTrips = sql`count(distinct ${tripDocuments.tripId})`
  const rows = await database
    .select({
      city: sql<string>`mode() within group (order by btrim(${nfeAddresses.city}))`,
      cityCode: nfeAddresses.cityCode,
      frequency: sql<string>`case when ${distinctTrips} >= ${CONTRACTOR_COVERAGE_WEEKLY_MIN_TRIPS} then ${CONTRACTOR_COVERAGE_FREQUENCY.weekly} else ${CONTRACTOR_COVERAGE_FREQUENCY.monthly} end`,
      state: sql<string>`mode() within group (order by upper(btrim(${nfeAddresses.state})))`,
    })
    .from(nfeDocuments)
    .innerJoin(
      tripDocuments,
      and(
        eq(tripDocuments.companyId, nfeDocuments.companyId),
        eq(tripDocuments.nfeDocumentId, nfeDocuments.id),
        isNull(tripDocuments.releasedAt),
      ),
    )
    .innerJoin(
      nfeParticipants,
      and(
        eq(nfeParticipants.companyId, nfeDocuments.companyId),
        eq(nfeParticipants.documentId, nfeDocuments.id),
        eq(nfeParticipants.role, 'recipient'),
      ),
    )
    .innerJoin(
      nfeAddresses,
      and(
        eq(nfeAddresses.companyId, nfeParticipants.companyId),
        eq(nfeAddresses.participantId, nfeParticipants.id),
        eq(
          nfeAddresses.id,
          sql`(select a.id from nfe_addresses a where a.company_id = ${nfeParticipants.companyId} and a.participant_id = ${nfeParticipants.id} order by a.created_at, a.id limit 1)`,
        ),
      ),
    )
    .where(
      and(
        eq(nfeDocuments.companyId, input.companyId),
        IS_DELIVERED,
        isNotNull(tripDocuments.deliveredAt),
        gte(tripDocuments.deliveredAt, windowStart),
        lt(tripDocuments.deliveredAt, today),
        sql`${nfeAddresses.cityCode} ~ '^[0-9]{7}$'`,
        sql`nullif(btrim(${nfeAddresses.city}), '') is not null`,
        sql`upper(btrim(${nfeAddresses.state})) ~ '^[A-Z]{2}$'`,
        sql`not (${nfeAddresses.cityCode} = any(${textArray(own.codes)}))`,
        sql`not (${NORMALIZED_NAME(sql`${nfeAddresses.city}`, sql`${nfeAddresses.state}`)} = any(${textArray(own.names)}))`,
      ),
    )
    .groupBy(nfeAddresses.cityCode)
    .having(
      and(
        sql`${distinctTrips} >= ${CONTRACTOR_COVERAGE_MIN_TRIPS}`,
        sql`count(distinct ${nfeParticipants.taxId}) >= ${CONTRACTOR_COVERAGE_MIN_RECIPIENTS}`,
      ),
    )
    .orderBy(
      sql`(${distinctTrips} >= ${CONTRACTOR_COVERAGE_WEEKLY_MIN_TRIPS}) desc`,
      sql`mode() within group (order by btrim(${nfeAddresses.city}))`,
      nfeAddresses.cityCode,
    )
    .limit(CONTRACTOR_COVERAGE_ROW_LIMIT)

  return rows.flatMap((row): ContractorCoverageCity[] => {
    if (row.cityCode === null) return []
    const frequency =
      row.frequency === CONTRACTOR_COVERAGE_FREQUENCY.weekly
        ? CONTRACTOR_COVERAGE_FREQUENCY.weekly
        : CONTRACTOR_COVERAGE_FREQUENCY.monthly

    return [{ city: row.city, cityCode: row.cityCode, frequency, state: row.state }]
  })
}
