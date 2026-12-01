/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'

import { contractorAddressChangeRequests } from '../../database/contractor-address-change.schema.js'
import { identityUserProfiles } from '../../database/identity-user-profile.schema.js'
import { userCompanyMemberships } from '../../database/identity.schema.js'
import { nfeAddresses, nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { violatedUniqueConstraint } from '../../database/postgres-error.support.js'
import { tripDocuments, trips } from '../../database/trip.schema.js'
import type {
  AddressChangeAddress,
  AddressChangeDecisionCandidate,
  AddressChangeDocumentState,
  AddressChangeRequestRecord,
  AddressChangeTarget,
  ContractorAddressChangeRepositoryPort,
} from '../application/contractor-address-change.use-case.js'
import { ContractorAddressChangeAlreadyPendingError } from '../domain/contractor-portal.error.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import { CONTRACTOR_ROLES } from './contractor-delivery.query.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const CITY_CANDIDATE_LIMIT = 2000

const ONE_PENDING_INDEX = 'contractor_address_change_requests_one_pending_idx'

const REQUEST_COLUMNS = {
  city: contractorAddressChangeRequests.city,
  cityCode: contractorAddressChangeRequests.cityCode,
  complement: contractorAddressChangeRequests.complement,
  createdAt: contractorAddressChangeRequests.createdAt,
  decidedAt: contractorAddressChangeRequests.decidedAt,
  decisionNote: contractorAddressChangeRequests.decisionNote,
  district: contractorAddressChangeRequests.district,
  id: contractorAddressChangeRequests.id,
  number: contractorAddressChangeRequests.number,
  postalCode: contractorAddressChangeRequests.postalCode,
  reason: contractorAddressChangeRequests.reason,
  state: contractorAddressChangeRequests.state,
  status: contractorAddressChangeRequests.status,
  street: contractorAddressChangeRequests.street,
} as const

/**
 * Spec 348 T4c. Toda leitura e escrita filtra por `company_id` do contexto; a nota da contratante é
 * resolvida pelo escopo do vínculo (ADR-0050 §4), nunca por id vindo do portal.
 */
export class DrizzleContractorAddressChangeRepository
  implements ContractorAddressChangeRepositoryPort
{
  public constructor(private readonly database: Database) {}

  public async findTarget(input: {
    readonly accessKey: string
    readonly companyId: string
    readonly scope: ContractorScope
  }): Promise<AddressChangeTarget | null> {
    const [row] = await this.database
      .select({
        nfeDocumentId: nfeDocuments.id,
        ...DOCUMENT_STATE_COLUMNS,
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
      .leftJoin(tripDocuments, liveTripDocumentJoin())
      .leftJoin(
        trips,
        and(eq(trips.companyId, tripDocuments.companyId), eq(trips.id, tripDocuments.tripId)),
      )
      .where(
        and(
          eq(nfeDocuments.companyId, input.companyId),
          eq(nfeDocuments.accessKey, input.accessKey),
        ),
      )
      .limit(1)

    if (row === undefined) return null
    return { nfeDocumentId: row.nfeDocumentId, ...toDocumentState(row) }
  }

  public async findLatestRequest(input: {
    readonly companyId: string
    readonly nfeDocumentId: string
  }): Promise<AddressChangeRequestRecord | null> {
    const [row] = await this.database
      .select(REQUEST_COLUMNS)
      .from(contractorAddressChangeRequests)
      .where(
        and(
          eq(contractorAddressChangeRequests.companyId, input.companyId),
          eq(contractorAddressChangeRequests.nfeDocumentId, input.nfeDocumentId),
        ),
      )
      .orderBy(
        desc(contractorAddressChangeRequests.createdAt),
        desc(contractorAddressChangeRequests.id),
      )
      .limit(1)

    return row ?? null
  }

  /**
   * O código IBGE da cidade digitada, emprestado de qualquer nota da empresa com a mesma cidade/UF
   * (sem caixa e sem espaço nas pontas). Sem acento-insensível de propósito: casar "Sertaozinho" com
   * "Sertãozinho" é palpite, e código errado põe a parada no município errado. `null` é aceito pelo
   * desvio — a parada agrupa por CEP e número.
   *
   * A caixa é comparada aqui, não no SQL: `lower()` do Postgres depende do locale do banco e, em `C`,
   * não baixa "Ã". As cidades distintas de uma UF numa empresa são poucas centenas no pior caso.
   */
  public async resolveCityCode(input: {
    readonly city: string
    readonly companyId: string
    readonly state: string
  }): Promise<string | null> {
    const rows = await this.database
      .selectDistinct({ city: nfeAddresses.city, cityCode: nfeAddresses.cityCode })
      .from(nfeAddresses)
      .where(
        and(
          eq(nfeAddresses.companyId, input.companyId),
          isNotNull(nfeAddresses.cityCode),
          isNotNull(nfeAddresses.city),
          sql`upper(trim(${nfeAddresses.state})) = ${input.state}`,
          sql`${nfeAddresses.cityCode} ~ '^[0-9]{7}$'`,
        ),
      )
      .limit(CITY_CANDIDATE_LIMIT)

    const wanted = normalizeCity(input.city)
    return rows.find((row) => normalizeCity(row.city ?? '') === wanted)?.cityCode ?? null
  }

  public async insertPending(input: {
    readonly address: AddressChangeAddress
    readonly cityCode: string | null
    readonly companyId: string
    readonly nfeDocumentId: string
    readonly reason: string | null
    readonly requestedByMembershipId: string
  }): Promise<AddressChangeRequestRecord> {
    try {
      const [row] = await this.database
        .insert(contractorAddressChangeRequests)
        .values({
          city: input.address.city,
          cityCode: input.cityCode,
          companyId: input.companyId,
          complement: input.address.complement,
          district: input.address.district,
          nfeDocumentId: input.nfeDocumentId,
          number: input.address.number,
          postalCode: input.address.postalCode,
          reason: input.reason,
          requestedByMembershipId: input.requestedByMembershipId,
          state: input.address.state,
          street: input.address.street,
        })
        .returning(REQUEST_COLUMNS)
      if (row === undefined) throw new Error('Address change request insert returned no row')
      return row
    } catch (error) {
      if (violatedUniqueConstraint(error) === ONE_PENDING_INDEX) {
        throw new ContractorAddressChangeAlreadyPendingError()
      }
      throw error
    }
  }

  public async findForDecision(input: {
    readonly companyId: string
    readonly requestId: string
  }): Promise<AddressChangeDecisionCandidate | null> {
    const [row] = await this.database
      .select({
        request: REQUEST_COLUMNS,
        requesterName: identityUserProfiles.name,
        ...DOCUMENT_STATE_COLUMNS,
      })
      .from(contractorAddressChangeRequests)
      .innerJoin(
        nfeDocuments,
        and(
          eq(nfeDocuments.companyId, contractorAddressChangeRequests.companyId),
          eq(nfeDocuments.id, contractorAddressChangeRequests.nfeDocumentId),
        ),
      )
      .innerJoin(
        userCompanyMemberships,
        and(
          eq(userCompanyMemberships.companyId, contractorAddressChangeRequests.companyId),
          eq(userCompanyMemberships.id, contractorAddressChangeRequests.requestedByMembershipId),
        ),
      )
      .leftJoin(
        identityUserProfiles,
        eq(identityUserProfiles.userId, userCompanyMemberships.userId),
      )
      .leftJoin(tripDocuments, liveTripDocumentJoin())
      .leftJoin(
        trips,
        and(eq(trips.companyId, tripDocuments.companyId), eq(trips.id, tripDocuments.tripId)),
      )
      .where(
        and(
          eq(contractorAddressChangeRequests.companyId, input.companyId),
          eq(contractorAddressChangeRequests.id, input.requestId),
        ),
      )
      .limit(1)

    if (row === undefined) return null
    return {
      document: toDocumentState(row),
      request: row.request,
      requesterName: row.requesterName ?? 'contratante',
    }
  }

  public async claimDecision(input: {
    readonly companyId: string
    readonly decidedByMembershipId: string
    readonly decisionNote: string | null
    readonly requestId: string
    readonly status: 'confirmed' | 'refused'
  }): Promise<boolean> {
    const rows = await this.database
      .update(contractorAddressChangeRequests)
      .set({
        decidedAt: sql`now()`,
        decidedByMembershipId: input.decidedByMembershipId,
        decisionNote: input.decisionNote,
        status: input.status,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(contractorAddressChangeRequests.companyId, input.companyId),
          eq(contractorAddressChangeRequests.id, input.requestId),
          eq(contractorAddressChangeRequests.status, 'pending'),
        ),
      )
      .returning({ id: contractorAddressChangeRequests.id })

    return rows.length === 1
  }

  public async releaseClaim(input: {
    readonly companyId: string
    readonly requestId: string
  }): Promise<void> {
    await this.database
      .update(contractorAddressChangeRequests)
      .set({
        decidedAt: null,
        decidedByMembershipId: null,
        decisionNote: null,
        status: 'pending',
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(contractorAddressChangeRequests.companyId, input.companyId),
          eq(contractorAddressChangeRequests.id, input.requestId),
          eq(contractorAddressChangeRequests.status, 'confirmed'),
          isNull(contractorAddressChangeRequests.deliveryAddressOverrideId),
        ),
      )
  }

  public async attachOverride(input: {
    readonly companyId: string
    readonly overrideId: string
    readonly requestId: string
  }): Promise<void> {
    await this.database
      .update(contractorAddressChangeRequests)
      .set({ deliveryAddressOverrideId: input.overrideId, updatedAt: sql`now()` })
      .where(
        and(
          eq(contractorAddressChangeRequests.companyId, input.companyId),
          eq(contractorAddressChangeRequests.id, input.requestId),
        ),
      )
  }
}

const DOCUMENT_STATE_COLUMNS = {
  deliveredAt: tripDocuments.deliveredAt,
  separationStatus: tripDocuments.separationStatus,
  tripDocumentId: tripDocuments.id,
  tripId: tripDocuments.tripId,
  tripStatus: trips.status,
} as const

/** O vínculo vivo da nota: a desvinculada (`released_at`) volta a ser nota sem viagem. */
function liveTripDocumentJoin() {
  return and(
    eq(tripDocuments.companyId, nfeDocuments.companyId),
    eq(tripDocuments.nfeDocumentId, nfeDocuments.id),
    isNull(tripDocuments.releasedAt),
  )
}

function toDocumentState(row: {
  readonly deliveredAt: Date | null
  readonly separationStatus: string | null
  readonly tripDocumentId: string | null
  readonly tripId: string | null
  readonly tripStatus: string | null
}): AddressChangeDocumentState {
  return {
    deliveredAt: row.deliveredAt,
    separationStatus: row.separationStatus as AddressChangeDocumentState['separationStatus'],
    tripDocumentId: row.tripDocumentId,
    tripId: row.tripId,
    tripStatus: row.tripStatus as AddressChangeDocumentState['tripStatus'],
  }
}

function normalizeCity(city: string): string {
  return city.trim().replace(/\s+/gu, ' ').toLocaleLowerCase('pt-BR')
}
