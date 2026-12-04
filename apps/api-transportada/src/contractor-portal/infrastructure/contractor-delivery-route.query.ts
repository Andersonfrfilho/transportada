/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B4: as paradas do contratante nas viagens em rota. O recorte é o mesmo da lista (participante da
 * nota com o documento do vínculo, empresa em toda junção); parada sem coordenada fica de fora da numeração, porque
 * não dá para desenhá-la. A posição real da parada só sai desta consulta para ordenar, e a política a descarta.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq, inArray, isNull } from 'drizzle-orm'

import { fleetVehicles } from '../../database/fleet.schema.js'
import { geocodedAddresses } from '../../database/geocoding.schema.js'
import { nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { tripDocuments, tripStops, trips } from '../../database/trip.schema.js'
import {
  buildContractorDeliveryRoutes,
  type ContractorDeliveryRoute,
} from '../domain/contractor-delivery-route.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import { IS_DELIVERED, IS_RETURNED } from './contractor-delivery-stage.support.js'
import { CONTRACTOR_ROLES } from './contractor-delivery.query.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const ROUTE_TRIP_STATUSES = ['dispatched', 'in_transit'] as const
/** Teto de linhas: o contratante tem poucas viagens em rota; o resto seria ruído. */
const ROUTE_ROW_LIMIT = 2000

export async function listContractorDeliveryRoutes(
  database: Database,
  input: {
    readonly companyId: string
    readonly rowLimit?: number
    readonly scope: ContractorScope
  },
): Promise<readonly ContractorDeliveryRoute[]> {
  const rows = await database
    .selectDistinct({
      accessKey: nfeDocuments.accessKey,
      isDelivered: IS_DELIVERED.mapWith(Boolean),
      isReturned: IS_RETURNED.mapWith(Boolean),
      latitude: geocodedAddresses.latitude,
      longitude: geocodedAddresses.longitude,
      sequence: tripStops.sequence,
      stopId: tripStops.id,
      tripId: trips.id,
      trailerVehicleId: trips.trailerVehicleId,
      vehicleType: fleetVehicles.vehicleType,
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
    .innerJoin(
      tripDocuments,
      and(
        eq(tripDocuments.companyId, nfeDocuments.companyId),
        eq(tripDocuments.nfeDocumentId, nfeDocuments.id),
        isNull(tripDocuments.releasedAt),
      ),
    )
    .innerJoin(
      trips,
      and(
        eq(trips.companyId, tripDocuments.companyId),
        eq(trips.id, tripDocuments.tripId),
        inArray(trips.status, [...ROUTE_TRIP_STATUSES]),
      ),
    )
    .innerJoin(
      tripStops,
      and(eq(tripStops.companyId, tripDocuments.companyId), eq(tripStops.id, tripDocuments.stopId)),
    )
    .innerJoin(geocodedAddresses, eq(geocodedAddresses.addressKey, tripStops.addressKey))
    .leftJoin(
      fleetVehicles,
      and(eq(fleetVehicles.companyId, trips.companyId), eq(fleetVehicles.id, trips.vehicleId)),
    )
    .where(eq(nfeDocuments.companyId, input.companyId))
    // Sem ordem o corte do teto escolheria linhas ao acaso: a viagem inteira, parada a parada, em ordem estável.
    .orderBy(trips.id, tripStops.sequence, tripStops.id, nfeDocuments.accessKey)
    .limit(input.rowLimit ?? ROUTE_ROW_LIMIT)

  return buildContractorDeliveryRoutes(rows)
}
