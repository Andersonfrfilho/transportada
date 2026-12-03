/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 Fase 3: um mundo pequeno para as consultas das recomendações — uma empresa, um contratante amarrado
 * (`OWN_TAX_ID`), notas dele e de outros contratantes da mesma empresa, viagens por chave e endereços geocodificados.
 * Só dado fictício.
 */
import { SQL } from 'bun'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import { DrizzleContractorPortalRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companies,
  contractorPortalBindings,
  contractors,
  fleetVehicles,
  geocodedAddresses,
  identityUsers,
  nfeAddresses,
  nfeDocuments,
  nfeImports,
  nfeParticipants,
  storedObjects,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import { tripDocuments, tripStops, trips } from '../../src/database/trip.schema.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'

export const OWN_TAX_ID = '30290856000160'
export const NEIGHBOR_TAX_ID = '12345678000190'

export type PortalWorldDatabase = ReturnType<typeof createDrizzleProvider>

export type WorldNote = {
  readonly addressKey?: string
  readonly city: string
  readonly cityCode?: string
  readonly deliveredAt?: string
  readonly emitterTax?: string
  /** Previsão da parada (spec 354 T4.2: atrasadas e "o que chega hoje"). */
  readonly estimatedArrivalAt?: string
  readonly issuedAt: string
  readonly note?: string
  /** Sem ele, `97NNNN` pelo índice; com ele, notas de mesmo número (spec 354 T4.2). */
  readonly number?: string
  readonly recipientName: string
  readonly recipientTax: string
  /** Nota devolvida: continua com carimbo de entrega, mas não é entrega concluída. */
  readonly returned?: boolean
  readonly series?: string
  readonly state?: string
  /** Notas com a mesma chave vão na mesma viagem; a cobertura conta viagens distintas. */
  readonly tripKey?: string
  readonly value?: string
}

export type PortalWorld = {
  readonly companyId: string
  readonly context: CompanyContext
  readonly repository: DrizzleContractorPortalRepository
  readonly scope: Awaited<ReturnType<DrizzleContractorPortalRepository['resolveScope']>>
}

export async function seedPortalWorld(
  database: PortalWorldDatabase,
  notes: readonly WorldNote[],
  options: { readonly geocoded?: Readonly<Record<string, readonly [string, string]>> } = {},
): Promise<PortalWorld> {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  const contractorId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()
  const tripIds = new Map<string, string>()

  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: membershipId, status: 'active', userId })
  await database.db
    .insert(contractors)
    .values({ companyId, displayName: 'Contratante', id: contractorId, taxId: OWN_TAX_ID })
  await database.db
    .insert(contractorPortalBindings)
    .values({ companyId, contractorId, id: crypto.randomUUID(), membershipId })
  await database.db.insert(fleetVehicles).values({
    companyId,
    id: vehicleId,
    plate: 'GCQ8E47',
    role: 'traction',
    state: 'SP',
    vehicleType: 'tractor_unit',
  })
  await database.db.insert(nfeImports).values({
    companyId,
    correlationId: 'correlation-world',
    id: importId,
    idempotencyKey: 'world',
    requestFingerprint: 'fingerprint-world',
    requestedByUserId: userId,
    source: 'upload',
    status: 'completed',
  })
  for (const [key, [latitude, longitude]] of Object.entries(options.geocoded ?? {})) {
    await database.db
      .insert(geocodedAddresses)
      .values({ addressKey: key, latitude, longitude, precision: 'street', source: 'manual' })
      .onConflictDoNothing()
  }

  for (const [index, item] of notes.entries()) {
    const tripKey = item.tripKey ?? 'trip-default'
    let tripId = tripIds.get(tripKey)
    if (tripId === undefined) {
      tripId = crypto.randomUUID()
      tripIds.set(tripKey, tripId)
      await database.db
        .insert(trips)
        .values({ companyId, id: tripId, status: 'dispatched', vehicleId })
    }
    await seedNote({ companyId, database, importId, index, item, tripId, userId })
  }

  const context = { companyId, membershipId, userId } as unknown as CompanyContext
  const repository = new DrizzleContractorPortalRepository(database.db)

  return { companyId, context, repository, scope: await repository.resolveScope({ context }) }
}

async function seedNote(input: {
  readonly companyId: string
  readonly database: PortalWorldDatabase
  readonly importId: string
  readonly index: number
  readonly item: WorldNote
  readonly tripId: string
  readonly userId: string
}): Promise<void> {
  const { companyId, database, index, item, tripId } = input
  const documentId = crypto.randomUUID()
  const xmlObjectId = crypto.randomUUID()
  const recipientId = crypto.randomUUID()
  const number = item.number ?? `97${String(index).padStart(4, '0')}`
  const value = `${item.value ?? '100.00'}00`
  await database.db.insert(storedObjects).values({
    bucket: 'integration',
    companyId,
    id: xmlObjectId,
    mimeType: 'application/xml',
    objectKey: `nfe/world-${index}.xml`,
    provider: 's3',
    purpose: 'nfe_document',
    sha256: String(index + 1).padStart(64, '0'),
    sizeBytes: 100n,
    status: 'final',
  })
  await database.db.insert(nfeDocuments).values({
    accessKey: `35${String(index).padStart(4, '0')}${'8'.repeat(38)}`,
    authorizationProtocol: `protocol-${number}`,
    companyId,
    createdByUserId: input.userId,
    freightValue: '0.0000',
    id: documentId,
    importId: input.importId,
    issuedAt: new Date(item.issuedAt),
    model: '55',
    number,
    operationNature: 'Venda',
    operationType: '1',
    productsValue: value,
    series: item.series ?? '1',
    source: 'upload',
    status: 'authorized',
    totalValue: value,
    xmlObjectId,
    xmlSha256: String(index + 1).padStart(64, '0'),
  })
  await database.db.insert(nfeParticipants).values([
    {
      companyId,
      documentId,
      id: crypto.randomUUID(),
      legalName: 'Emitente',
      role: 'emitter',
      taxId: item.emitterTax ?? OWN_TAX_ID,
    },
    {
      companyId,
      documentId,
      id: recipientId,
      legalName: item.recipientName,
      role: 'recipient',
      taxId: item.recipientTax,
    },
  ])
  await database.db.insert(nfeAddresses).values({
    city: item.city,
    cityCode: item.cityCode ?? null,
    companyId,
    participantId: recipientId,
    state: item.state ?? 'SP',
  })
  const stopId = crypto.randomUUID()
  await database.db.insert(tripStops).values({
    addressKey: item.addressKey ?? `stop-${index}`,
    companyId,
    ...(item.estimatedArrivalAt === undefined
      ? {}
      : { estimatedArrivalAt: new Date(item.estimatedArrivalAt) }),
    id: stopId,
    label: 'Parada',
    sequence: BigInt(index + 1),
    tripId,
  })
  await database.db.insert(tripDocuments).values({
    companyId,
    id: crypto.randomUUID(),
    nfeDocumentId: documentId,
    separationStatus:
      item.returned === true ? 'returned' : item.deliveredAt === undefined ? 'loaded' : 'delivered',
    stopId,
    tripId,
    ...(item.returned === true ? { returnReason: 'recipient_absent' } : {}),
    ...(item.deliveredAt === undefined ? {} : { deliveredAt: new Date(item.deliveredAt) }),
  })
}

export type SharedWorldDatabase = {
  readonly close: () => Promise<void>
  readonly database: PortalWorldDatabase
}

/** Banco descartável por arquivo de teste: criado no `beforeAll`, apagado no `afterAll`. */
export async function openSharedWorldDatabase(
  databaseUrl: string,
  prefix: string,
): Promise<SharedWorldDatabase> {
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`
  const url = new URL(databaseUrl)
  url.pathname = `/${name}`
  url.search = ''
  try {
    // Disposable database identifiers cannot be parameterized.
    await admin.unsafe(`create database "${name}"`)
    await runDatabaseMigrations({ connectionString: url.toString() })
  } finally {
    await admin.close({ timeout: 0 })
  }
  const database = createDrizzleProvider({ connection: url.toString() })

  return {
    close: async () => {
      await database.close()
      const dropper = new SQL(databaseUrl, { max: 1 })
      try {
        await dropper.unsafe(`drop database if exists "${name}" with (force)`)
      } finally {
        await dropper.close({ timeout: 0 })
      }
    },
    database,
  }
}
