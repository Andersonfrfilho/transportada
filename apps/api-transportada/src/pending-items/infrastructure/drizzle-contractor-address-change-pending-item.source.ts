/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, desc, eq, isNull, lt, or, type SQL } from 'drizzle-orm'

import { formatAddressChangeLabel } from '../../contractor-portal/application/contractor-address-change.use-case.js'
import { resolveAddressChangeEligibility } from '../../contractor-portal/domain/address-change-eligibility.policy.js'
import { contractorAddressChangeRequests } from '../../database/contractor-address-change.schema.js'
import { identityUserProfiles } from '../../database/identity-user-profile.schema.js'
import { userCompanyMemberships } from '../../database/identity.schema.js'
import { nfeDocuments } from '../../database/nfe.schema.js'
import {
  tripDocuments,
  trips,
  type TripDocumentSeparationStatus,
  type TripStatus,
} from '../../database/trip.schema.js'
import { decodeKeysetCursor, encodeKeysetCursor } from '../../shared/keyset-cursor.support.js'
import type {
  ListPendingItemSourceInput,
  PendingItemPage,
  PendingItemSourcePort,
} from '../application/pending-item-source.port.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

/** Só os abertos e só da empresa do token. */
export function buildAddressChangePendingItemFilters(input: {
  readonly companyId: string
  readonly cursor: { readonly createdAt: Date; readonly id: string } | null
}): readonly SQL[] {
  const filters: SQL[] = [
    eq(contractorAddressChangeRequests.companyId, input.companyId),
    eq(contractorAddressChangeRequests.status, 'pending'),
  ]
  if (input.cursor !== null) {
    const cursorClause = or(
      lt(contractorAddressChangeRequests.createdAt, input.cursor.createdAt),
      and(
        eq(contractorAddressChangeRequests.createdAt, input.cursor.createdAt),
        lt(contractorAddressChangeRequests.id, input.cursor.id),
      ),
    )
    if (cursorClause !== undefined) filters.push(cursorClause)
  }
  return filters
}

/**
 * Spec 348 T4c (D23): o pedido de alteração de endereço da contratante espera o escritório aqui. A
 * linha já diz se "Confirmar" vale agora (`confirmable`) e, se não, por quê (`blockReason`: o motivo
 * da janela ou `not_in_trip`), com a mesma regra que a confirmação cobra — a tela só espelha.
 */
export function createContractorAddressChangePendingItemSource(dependencies: {
  readonly database: Database
}): PendingItemSourcePort {
  return {
    kind: 'contractorAddressChangeRequested',
    async list({ companyId, cursor, limit }: ListPendingItemSourceInput): Promise<PendingItemPage> {
      const rows = await dependencies.database
        .select({
          city: contractorAddressChangeRequests.city,
          complement: contractorAddressChangeRequests.complement,
          createdAt: contractorAddressChangeRequests.createdAt,
          deliveredAt: tripDocuments.deliveredAt,
          district: contractorAddressChangeRequests.district,
          documentNumber: nfeDocuments.number,
          documentSeries: nfeDocuments.series,
          id: contractorAddressChangeRequests.id,
          number: contractorAddressChangeRequests.number,
          postalCode: contractorAddressChangeRequests.postalCode,
          reason: contractorAddressChangeRequests.reason,
          requesterName: identityUserProfiles.name,
          separationStatus: tripDocuments.separationStatus,
          state: contractorAddressChangeRequests.state,
          street: contractorAddressChangeRequests.street,
          tripDocumentId: tripDocuments.id,
          tripId: tripDocuments.tripId,
          tripStatus: trips.status,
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
        .where(
          and(
            ...buildAddressChangePendingItemFilters({
              companyId,
              cursor: decodeKeysetCursor(cursor),
            }),
          ),
        )
        .orderBy(
          desc(contractorAddressChangeRequests.createdAt),
          desc(contractorAddressChangeRequests.id),
        )
        .limit(limit + 1)

      const pageRows = rows.slice(0, limit)
      const last = pageRows.at(-1)
      return {
        items: pageRows.map((row) => {
          const eligibility = resolveAddressChangeEligibility({
            deliveredAt: row.deliveredAt,
            separationStatus: row.separationStatus as TripDocumentSeparationStatus | null,
            tripStatus: row.tripStatus as TripStatus | null,
          })
          const blockReason = !eligibility.allowed
            ? eligibility.reason
            : row.tripDocumentId === null
              ? 'not_in_trip'
              : null
          return {
            createdAt: row.createdAt,
            details: {
              blockReason,
              confirmable: blockReason === null ? 'true' : 'false',
              documentNumber: row.documentNumber,
              documentSeries: row.documentSeries,
              reason: row.reason,
              requestedAt: row.createdAt.toISOString(),
              requesterName: row.requesterName ?? null,
              tripId: row.tripId,
            },
            entityId: row.id,
            entityType: 'addressChangeRequest' as const,
            kind: 'contractorAddressChangeRequested' as const,
            label: formatAddressChangeLabel(row),
          }
        }),
        nextCursor: rows.length > limit && last !== undefined ? encodeKeysetCursor(last) : null,
      }
    },
    requiredPermission: 'trip.manage',
  }
}
