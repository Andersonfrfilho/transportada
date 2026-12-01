/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T4c (D23, CA08) contra o Postgres de verdade: a contratante pede a alteração só da nota
 * dela e só na janela; o pedido aparece em Pendências da empresa dela (e não da vizinha); confirmar
 * aplica o desvio de endereço da ADR-0043 §3 e deixa a trilha (quem pediu, quem decidiu, qual desvio);
 * recusar guarda a observação; nada disso toca a NF-e.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { eq } from 'drizzle-orm'

import { createContractorAddressChangeUseCase } from '../../src/contractor-portal/application/contractor-address-change.use-case.js'
import { DrizzleContractorAddressChangeRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-address-change.repository.js'
import { DrizzleContractorPortalRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
import { contractorAddressChangeRequests } from '../../src/database/contractor-address-change.schema.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companies,
  contractorPortalBindings,
  contractors,
  fleetVehicles,
  identityUsers,
  nfeAddresses,
  nfeDocuments,
  nfeImports,
  nfeParticipants,
  storedObjects,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import { identityUserProfiles } from '../../src/database/identity-user-profile.schema.js'
import { deliveryAddressOverrides, tripDocuments, trips } from '../../src/database/trip.schema.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import { createContractorAddressChangePendingItemSource } from '../../src/pending-items/infrastructure/drizzle-contractor-address-change-pending-item.source.js'
import { overrideDeliveryAddress } from '../../src/trips/application/override-delivery-address.use-case.js'
import { DrizzleDeliveryAddressOverrideRepository } from '../../src/trips/infrastructure/drizzle-delivery-address-override.repository.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const OWN_TAX_ID = '30290856000160'
const OTHER_TAX_ID = '12345678000190'

const ADDRESS = {
  city: 'Sertãozinho',
  complement: null,
  district: 'Centro',
  number: '120',
  postalCode: '14160000',
  state: 'SP',
  street: 'Av. Dr. Pedro Rosa',
} as const

describe('a alteração de endereço pelo portal contra Postgres (spec 348 T4c)', () => {
  testWithPostgres('pede na janela, recusa fora dela e não alcança a nota do vizinho', async () => {
    const database = requireDatabase()
    const world = await seedWorld(database)
    const useCase = createUseCase(database)

    const received = await useCase.read({
      accessKey: world.keys.received,
      context: world.contractor,
    })
    expect(received).toEqual({ eligibility: { allowed: true, reason: null }, request: null })

    const loaded = await useCase.read({ accessKey: world.keys.loaded, context: world.contractor })
    expect(loaded.eligibility).toEqual({ allowed: false, reason: 'loaded' })
    await expect(
      useCase.request({
        accessKey: world.keys.loaded,
        address: ADDRESS,
        context: world.contractor,
        reason: null,
      }),
    ).rejects.toMatchObject({ code: 'ADDRESS_CHANGE_NOT_ALLOWED', status: 409 })

    await expect(
      useCase.request({
        accessKey: world.keys.neighbour,
        address: ADDRESS,
        context: world.contractor,
        reason: null,
      }),
    ).rejects.toMatchObject({ code: 'CONTRACTOR_DELIVERY_NOT_FOUND', status: 404 })

    const request = await useCase.request({
      accessKey: world.keys.separating,
      address: ADDRESS,
      context: world.contractor,
      reason: 'Loja mudou',
    })
    expect(request.status).toBe('pending')
    /** O código IBGE veio de outra nota da empresa na mesma cidade, sem acento-insensível. */
    expect(request.cityCode).toBe('3551702')

    await expect(
      useCase.request({
        accessKey: world.keys.separating,
        address: ADDRESS,
        context: world.contractor,
        reason: null,
      }),
    ).rejects.toMatchObject({ code: 'ADDRESS_CHANGE_ALREADY_PENDING', status: 409 })

    const state = await useCase.read({
      accessKey: world.keys.separating,
      context: world.contractor,
    })
    expect(state.request?.status).toBe('pending')
  })

  testWithPostgres(
    'aparece em Pendências só da empresa dele, e confirmar aplica o desvio com a trilha',
    async () => {
      const database = requireDatabase()
      const world = await seedWorld(database)
      const other = await seedWorld(database)
      const useCase = createUseCase(database)
      const source = createContractorAddressChangePendingItemSource({ database: database.db })

      const separating = await useCase.request({
        accessKey: world.keys.separating,
        address: ADDRESS,
        context: world.contractor,
        reason: 'Loja mudou',
      })
      await useCase.request({
        accessKey: world.keys.received,
        address: { ...ADDRESS, city: 'Cidade Sem Nota' },
        context: world.contractor,
        reason: null,
      })
      await useCase.request({
        accessKey: other.keys.received,
        address: ADDRESS,
        context: other.contractor,
        reason: null,
      })

      const page = await source.list({ companyId: world.companyId, cursor: null, limit: 20 })
      expect(page.items).toHaveLength(2)
      const byConfirmable = new Map(page.items.map((item) => [item.details?.confirmable, item]))
      expect(byConfirmable.get('true')?.details).toMatchObject({
        blockReason: null,
        documentNumber: '900002',
        reason: 'Loja mudou',
        requesterName: 'Maria Compras',
      })
      expect(byConfirmable.get('true')?.label).toBe(
        'Av. Dr. Pedro Rosa, 120 - Centro, Sertãozinho/SP · CEP 14160-000',
      )
      /** A nota "Recebida" espera: confirmar só depois de entrar numa viagem. */
      expect(byConfirmable.get('false')?.details).toMatchObject({ blockReason: 'not_in_trip' })

      const notInTrip = byConfirmable.get('false')?.entityId ?? ''
      await expect(
        useCase.confirm({ context: world.office, requestId: notInTrip }),
      ).rejects.toMatchObject({
        code: 'ADDRESS_CHANGE_NOT_IN_TRIP',
      })
      /** Pedido de outra empresa responde como inexistente. */
      await expect(
        useCase.confirm({ context: other.office, requestId: separating.id }),
      ).rejects.toMatchObject({
        code: 'ADDRESS_CHANGE_REQUEST_NOT_FOUND',
        status: 404,
      })

      await useCase.confirm({ context: world.office, requestId: separating.id })

      const [stored] = await database.db
        .select()
        .from(contractorAddressChangeRequests)
        .where(eq(contractorAddressChangeRequests.id, separating.id))
      expect(stored?.status).toBe('confirmed')
      expect(stored?.decidedByMembershipId).toBe(world.office.membershipId)
      expect(stored?.decidedAt).toBeInstanceOf(Date)
      expect(stored?.requestedByMembershipId).toBe(world.contractor.membershipId)

      const [override] = await database.db
        .select()
        .from(deliveryAddressOverrides)
        .where(eq(deliveryAddressOverrides.id, stored?.deliveryAddressOverrideId ?? ''))
      expect(override).toMatchObject({
        actorUserId: world.office.userId,
        newCityCode: '3551702',
        newNumber: '120',
        newPostalCode: '14160000',
        reason: 'Loja mudou',
        requestedBy: 'Contratante pelo portal: Maria Compras',
        tripDocumentId: world.separatingTripDocumentId,
      })

      /** O XML/cadastro da nota não muda: o endereço da NF-e continua o original. */
      const addresses = await database.db
        .select({ postalCode: nfeAddresses.postalCode })
        .from(nfeAddresses)
        .where(eq(nfeAddresses.companyId, world.companyId))
      expect(addresses.map((row) => row.postalCode)).not.toContain('14160000')

      await expect(
        useCase.confirm({ context: world.office, requestId: separating.id }),
      ).rejects.toMatchObject({
        code: 'ADDRESS_CHANGE_ALREADY_DECIDED',
      })
      const after = await source.list({ companyId: world.companyId, cursor: null, limit: 20 })
      expect(after.items.map((item) => item.entityId)).toEqual([notInTrip])

      const portal = await useCase.read({
        accessKey: world.keys.separating,
        context: world.contractor,
      })
      expect(portal.request?.status).toBe('confirmed')
    },
  )

  testWithPostgres('recusar guarda a observação e libera um pedido novo', async () => {
    const database = requireDatabase()
    const world = await seedWorld(database)
    const useCase = createUseCase(database)

    const first = await useCase.request({
      accessKey: world.keys.received,
      address: ADDRESS,
      context: world.contractor,
      reason: null,
    })
    await useCase.refuse({
      context: world.office,
      note: 'Endereço fora da rota',
      requestId: first.id,
    })

    const state = await useCase.read({ accessKey: world.keys.received, context: world.contractor })
    expect(state.request).toMatchObject({
      decisionNote: 'Endereço fora da rota',
      status: 'refused',
    })

    const second = await useCase.request({
      accessKey: world.keys.received,
      address: { ...ADDRESS, number: '130' },
      context: world.contractor,
      reason: null,
    })
    expect(second.status).toBe('pending')
  })
})

function createUseCase(database: TestDatabase) {
  const overrides = new DrizzleDeliveryAddressOverrideRepository(database.db)
  const portal = new DrizzleContractorPortalRepository(database.db)
  return createContractorAddressChangeUseCase({
    applyOverride: (input) =>
      overrideDeliveryAddress({
        actorUserId: input.context.userId,
        companyId: input.context.companyId,
        newAddress: input.newAddress,
        newLabel: input.newLabel,
        reason: input.reason,
        repository: overrides,
        requestedBy: input.requestedBy,
        tripDocumentId: input.documentId,
      }),
    repository: new DrizzleContractorAddressChangeRepository(database.db),
    resolveScope: (input) => portal.resolveScope(input),
  })
}

type World = {
  readonly companyId: string
  readonly contractor: CompanyContext
  readonly keys: {
    readonly loaded: string
    readonly neighbour: string
    readonly received: string
    readonly separating: string
  }
  readonly office: CompanyContext
  readonly separatingTripDocumentId: string
}

let sequence = 0

async function seedWorld(database: TestDatabase): Promise<World> {
  sequence += 1
  const companyId = crypto.randomUUID()
  const contractorUserId = crypto.randomUUID()
  const officeUserId = crypto.randomUUID()
  const contractorMembershipId = crypto.randomUUID()
  const officeMembershipId = crypto.randomUUID()
  const contractorId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const draftTripId = crypto.randomUUID()
  const loadingTripId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()

  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db.insert(identityUsers).values([
    { id: contractorUserId, status: 'active' },
    { id: officeUserId, status: 'active' },
  ])
  await database.db.insert(identityUserProfiles).values([
    {
      contactAddress: 'maria@example.com',
      contactChannel: 'email',
      name: 'Maria Compras',
      userId: contractorUserId,
      username: `maria${sequence}${companyId.slice(0, 6)}`,
    },
    {
      contactAddress: 'op@example.com',
      contactChannel: 'email',
      name: 'Operador',
      userId: officeUserId,
      username: `op${sequence}${companyId.slice(0, 6)}`,
    },
  ])
  await database.db.insert(userCompanyMemberships).values([
    { companyId, id: contractorMembershipId, status: 'active', userId: contractorUserId },
    { companyId, id: officeMembershipId, status: 'active', userId: officeUserId },
  ])
  await database.db
    .insert(contractors)
    .values({ companyId, displayName: 'Padaria Real', id: contractorId, taxId: OWN_TAX_ID })
  await database.db.insert(contractorPortalBindings).values({
    companyId,
    contractorId,
    id: crypto.randomUUID(),
    membershipId: contractorMembershipId,
  })
  await database.db.insert(fleetVehicles).values({
    companyId,
    id: vehicleId,
    plate: `ABC${String(sequence).padStart(4, '0')}`,
    role: 'traction',
    state: 'SP',
    vehicleType: 'truck',
  })
  await database.db.insert(trips).values([
    { companyId, id: draftTripId, status: 'draft', vehicleId },
    { companyId, id: loadingTripId, status: 'loading', vehicleId },
  ])
  await database.db.insert(nfeImports).values({
    companyId,
    correlationId: `correlation-348-${sequence}`,
    id: importId,
    idempotencyKey: `348-${sequence}`,
    requestFingerprint: `fingerprint-348-${sequence}`,
    requestedByUserId: officeUserId,
    source: 'upload',
    status: 'completed',
  })

  const prefix = String(sequence % 10)
  const documents = [
    { key: 'received', number: '900001', taxId: OWN_TAX_ID, trip: null },
    {
      key: 'separating',
      number: '900002',
      taxId: OWN_TAX_ID,
      trip: { id: draftTripId, status: 'pending' as const },
    },
    {
      key: 'loaded',
      number: '900003',
      taxId: OWN_TAX_ID,
      trip: { id: loadingTripId, status: 'loaded' as const },
    },
    { key: 'neighbour', number: '900004', taxId: OTHER_TAX_ID, trip: null },
  ] as const
  const keys: Record<string, string> = {}
  let separatingTripDocumentId = ''

  for (const [index, document] of documents.entries()) {
    const documentId = crypto.randomUUID()
    const xmlObjectId = crypto.randomUUID()
    const participantId = crypto.randomUUID()
    const accessKey = `${prefix}${String(index)}${companyId.replaceAll(/\D/gu, '').padEnd(42, '7').slice(0, 42)}`
    keys[document.key] = accessKey
    await database.db.insert(storedObjects).values({
      bucket: 'integration',
      companyId,
      id: xmlObjectId,
      mimeType: 'application/xml',
      objectKey: `nfe/348-${companyId}-${document.number}.xml`,
      provider: 's3',
      purpose: 'nfe_document',
      sha256: crypto.randomUUID().replaceAll('-', '').padEnd(64, '0'),
      sizeBytes: 100n,
      status: 'final',
    })
    await database.db.insert(nfeDocuments).values({
      accessKey,
      authorizationProtocol: `protocol-${document.number}`,
      companyId,
      createdByUserId: officeUserId,
      freightValue: '0.0000',
      id: documentId,
      importId,
      issuedAt: new Date(`2026-11-1${index}T06:00:00.000Z`),
      model: '55',
      number: document.number,
      operationNature: 'Venda',
      operationType: '1',
      productsValue: '1000.0000',
      series: '1',
      source: 'upload',
      status: 'authorized',
      totalValue: '1000.0000',
      xmlObjectId,
      xmlSha256: crypto.randomUUID().replaceAll('-', '').padEnd(64, '0'),
    })
    await database.db.insert(nfeParticipants).values({
      companyId,
      documentId,
      id: participantId,
      legalName: 'Padaria Real',
      role: 'recipient',
      taxId: document.taxId,
    })
    await database.db.insert(nfeAddresses).values({
      city: 'SERTÃOZINHO',
      cityCode: '3551702',
      companyId,
      number: '10',
      participantId,
      postalCode: '14160100',
      state: 'SP',
      street: 'Rua Antiga',
    })
    if (document.trip === null) continue
    const tripDocumentId = crypto.randomUUID()
    if (document.key === 'separating') separatingTripDocumentId = tripDocumentId
    await database.db.insert(tripDocuments).values({
      companyId,
      id: tripDocumentId,
      nfeDocumentId: documentId,
      separationStatus: document.trip.status,
      tripId: document.trip.id,
    })
  }

  return {
    companyId,
    contractor: {
      companyId,
      kind: 'company',
      membershipId: contractorMembershipId,
      permissions: new Set(['deliveries.track'] as const),
      roles: ['contractor'],
      userId: contractorUserId,
    },
    keys: keys as World['keys'],
    office: {
      companyId,
      kind: 'company',
      membershipId: officeMembershipId,
      permissions: new Set(['trip.manage'] as const),
      roles: ['operator'],
      userId: officeUserId,
    },
    separatingTripDocumentId,
  }
}

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

function requireDatabase(): TestDatabase {
  if (shared === undefined) throw new Error('A PostgreSQL test URL is required')
  return shared.database
}

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_348_${crypto.randomUUID().replaceAll('-', '')}`
  const url = new URL(databaseUrl)
  url.pathname = `/${name}`
  url.search = ''
  try {
    // Disposable database identifiers cannot be parameterized.
    await admin.unsafe(`create database "${name}"`)
    await runDatabaseMigrations({ connectionString: url.toString() })
    shared = { database: createDrizzleProvider({ connection: url.toString() }), name }
  } finally {
    await admin.close({ timeout: 0 })
  }
}, 120_000)

afterAll(async () => {
  if (databaseUrl === undefined || shared === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  try {
    await shared.database.close()
    await admin.unsafe(`drop database if exists "${shared.name}" with (force)`)
  } finally {
    await admin.close({ timeout: 0 })
  }
})
