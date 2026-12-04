/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 063 T003 — o recorte do contratante contra Postgres de verdade. Três coisas que só o banco
 * prova: a nota do vizinho não aparece, a nota que ainda não entrou em viagem aparece, e a nota
 * desvinculada da viagem volta a ser nota sem viagem em vez de nota entregue por ela.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq } from 'drizzle-orm'

import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companies,
  contractorPortalBindings,
  contractors,
  fleetVehicles,
  identityUsers,
  nfeDocuments,
  nfeImports,
  nfeParticipants,
  storedObjects,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import { geocodedAddresses } from '../../src/database/geocoding.schema.js'
import { tripDocuments, tripStops, trips } from '../../src/database/trip.schema.js'
import { createReadContractorDeliveryLocationUseCase } from '../../src/contractor-portal/application/read-contractor-delivery-location.use-case.js'
import { createRecordTripLocationUseCase } from '../../src/trips/application/record-trip-location.use-case.js'
import { DrizzleTripLocationRepository } from '../../src/trips/infrastructure/drizzle-trip-location.repository.js'
import { tripDrivers } from '../../src/database/trip.schema.js'
import { fleetDrivers } from '../../src/database/fleet.schema.js'
import { tripLocationPings } from '../../src/database/client-portal.schema.js'
import { createContractorExtraChargesUseCase } from '../../src/contractor-portal/application/contractor-extra-charges.use-case.js'
import { ContractorBatchNotFoundError } from '../../src/contractor-portal/domain/contractor-portal.error.js'
import { extraChargeBatches } from '../../src/database/delivery-client.schema.js'
import { createReadContractorDeliveryRoutesUseCase } from '../../src/contractor-portal/application/read-contractor-delivery-routes.use-case.js'
import { createReadContractorDeliveriesUseCase } from '../../src/contractor-portal/application/read-contractor-deliveries.use-case.js'
import {
  ContractorConversationNotAuthorizedError,
  ContractorNotBoundError,
} from '../../src/contractor-portal/domain/contractor-portal.error.js'
import { DrizzleContractorPortalRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const OWN_TAX_ID = '30290856000160'
const OTHER_TAX_ID = '12345678000190'

describe('o portal do contratante contra Postgres (spec 063 T003)', () => {
  testWithPostgres('mostra só as notas dos documentos amarrados à conta', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seedPortal(database)
      const useCase = createReadContractorDeliveriesUseCase({
        repository: new DrizzleContractorPortalRepository(database.db),
      })

      const deliveries = await useCase({ context: world.context })
      const byNumber = new Map(deliveries.map((delivery) => [delivery.number, delivery]))

      /** A nota do vizinho existe na mesma empresa, e não aparece. É o teste que importa. */
      expect(byNumber.has('900003')).toBe(false)

      /** Nota em viagem: o estado da separação e o da viagem chegam ao portal. */
      expect(byNumber.get('900001')?.separationStatus).toBe('loaded')
      expect(byNumber.get('900001')?.tripStatus).toBe('dispatched')

      /** Nota importada e ainda parada é "recebida", não ausência. */
      expect(byNumber.get('900002')?.separationStatus).toBeNull()
      expect(byNumber.get('900002')?.tripStatus).toBeNull()

      /** Nota desvinculada volta a ser nota sem viagem, não nota entregue por aquela. */
      expect(byNumber.get('900004')?.separationStatus).toBeNull()
      expect(byNumber.get('900004')?.tripStatus).toBeNull()

      expect(deliveries).toHaveLength(3)
    })
  })

  testWithPostgres(
    'a categoria do veículo vem do tipo; cavalo com carreta vale como carreta, sem viagem é desconhecida e a placa não sai (spec 354 RF-B3)',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seedPortal(database)
        const useCase = createReadContractorDeliveriesUseCase({
          repository: new DrizzleContractorPortalRepository(database.db),
        })
        const readByNumber = async () =>
          new Map((await useCase({ context: world.context })).map((item) => [item.number, item]))

        const before = await readByNumber()
        expect(before.get('900001')?.vehicleCategory).toBe('truck')
        expect(before.get('900002')?.vehicleCategory).toBe('unknown')

        const trailerId = crypto.randomUUID()
        await database.db.insert(fleetVehicles).values({
          companyId: world.companyId,
          id: trailerId,
          plate: 'ABC1D23',
          role: 'trailer',
          state: 'SP',
        })
        await database.db
          .update(trips)
          .set({ trailerVehicleId: trailerId })
          .where(and(eq(trips.companyId, world.companyId), eq(trips.id, world.tripId)))

        const after = await readByNumber()
        expect(after.get('900001')?.vehicleCategory).toBe('semitrailer')
        expect(JSON.stringify([...after.values()])).not.toMatch(/GCQ8E47|ABC1D23/u)
      })
    },
  )

  testWithPostgres(
    'a conta sem vínculo é recusada, e a de outro contratante não empresta',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seedPortal(database)
        const useCase = createReadContractorDeliveriesUseCase({
          repository: new DrizzleContractorPortalRepository(database.db),
        })

        await expect(useCase({ context: world.unboundContext })).rejects.toBeInstanceOf(
          ContractorNotBoundError,
        )
      })
    },
  )

  testWithPostgres(
    'o admin sem vínculo vê todos os contratantes; outro papel sem vínculo segue recusado',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seedPortal(database)
        const admin: CompanyContext = { ...world.unboundContext, roles: ['company-admin'] }
        const repository = new DrizzleContractorPortalRepository(database.db)

        const scope = await repository.resolveScope({ context: admin })
        expect([...scope.taxIds].sort()).toEqual([OTHER_TAX_ID, OWN_TAX_ID].sort())
        await expect(
          repository.resolveScope({ context: { ...world.unboundContext, roles: ['operator'] } }),
        ).rejects.toBeInstanceOf(ContractorNotBoundError)
        // Sem conversa para o admin, mas como "não autorizado" (a listagem segue) e não "sem vínculo" (derrubava a lista).
        await expect(
          repository.resolveConversationScope({ context: admin }),
        ).rejects.toBeInstanceOf(ContractorConversationNotAuthorizedError)
        expect(await repository.readPermissions({ context: admin })).toEqual({
          occurrenceConversation: false,
        })
      })
    },
  )

  testWithPostgres(
    'a rota numera só as paradas dele pela ordem relativa e nunca mostra a parada do vizinho (spec 354 RF-B4)',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seedPortal(database)
        const stops = [
          { key: 'a', sequence: 2n, latitude: '-21.1000000' },
          { key: 'neighbor', sequence: 5n, latitude: '-21.5000000' },
          { key: 'b', sequence: 9n, latitude: '-21.9000000' },
        ] as const
        const stopIds = new Map<string, string>()
        for (const stop of stops) {
          const addressKey = `${world.companyId}-${stop.key}`
          stopIds.set(stop.key, crypto.randomUUID())
          await database.db.insert(geocodedAddresses).values({
            addressKey,
            latitude: stop.latitude,
            longitude: '-47.8000000',
            externalPlaceId: `place-${stop.key}`,
            precision: 'rooftop',
            source: 'google',
          })
          await database.db.insert(tripStops).values({
            addressKey,
            companyId: world.companyId,
            id: stopIds.get(stop.key) as string,
            label: stop.key,
            sequence: stop.sequence,
            tripId: world.tripId,
          })
        }
        const documents = await database.db
          .select({ id: nfeDocuments.id, number: nfeDocuments.number })
          .from(nfeDocuments)
          .where(eq(nfeDocuments.companyId, world.companyId))
        const byNumber = new Map(documents.map((document) => [document.number, document.id]))
        const placements = [
          { number: '900001', stop: 'a' },
          { number: '900003', stop: 'neighbor' },
          { number: '900002', stop: 'b' },
        ] as const
        for (const placement of placements) {
          await database.db
            .insert(tripDocuments)
            .values({
              companyId: world.companyId,
              id: crypto.randomUUID(),
              nfeDocumentId: byNumber.get(placement.number) as string,
              separationStatus: 'loaded',
              stopId: stopIds.get(placement.stop) as string,
              tripId: world.tripId,
            })
            .onConflictDoNothing()
          await database.db
            .update(tripDocuments)
            .set({ stopId: stopIds.get(placement.stop) as string })
            .where(
              and(
                eq(tripDocuments.companyId, world.companyId),
                eq(tripDocuments.nfeDocumentId, byNumber.get(placement.number) as string),
              ),
            )
        }
        const useCase = createReadContractorDeliveryRoutesUseCase({
          repository: new DrizzleContractorPortalRepository(database.db),
        })

        const routes = await useCase({ context: world.context })

        expect(routes).toHaveLength(1)
        expect(routes[0]?.stops.map((stop) => stop.order)).toEqual([1, 2])
        expect(routes[0]?.stops.map((stop) => stop.latitude)).toEqual([
          '-21.1000000',
          '-21.9000000',
        ])
        expect(routes[0]?.stops.map((stop) => stop.isNext)).toEqual([true, false])
        expect(JSON.stringify(routes)).not.toContain('-21.5000000')
        expect(JSON.stringify(routes)).not.toMatch(/sequence|stopId|tripId|GCQ8E47/u)
      })
    },
  )

  testWithPostgres('contratante inativado fecha o portal da conta dele', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seedPortal(database)
      const repository = new DrizzleContractorPortalRepository(database.db)
      const useCase = createReadContractorDeliveriesUseCase({ repository })

      await database.db
        .update(contractors)
        .set({ status: 'inactive' })
        .where(
          and(eq(contractors.companyId, world.companyId), eq(contractors.id, world.contractorId)),
        )

      await expect(useCase({ context: world.context })).rejects.toBeInstanceOf(
        ContractorNotBoundError,
      )
    })
  })

  /**
   * O lote de outro contratante responde como lote inexistente — e a decisão **nem chega** ao ciclo
   * da 060. É o recorte, não a máquina de estados, que impede o vizinho de aprovar cobrança alheia.
   */
  testWithPostgres(
    'o lote do vizinho é ausência, e a decisão não chega ao ciclo da 060',
    async () => {
      await withSharedDatabase(async (database) => {
        const world = await seedPortal(database)
        const repository = new DrizzleContractorPortalRepository(database.db)
        const decided: unknown[] = []
        const useCase = createContractorExtraChargesUseCase({
          batches: {
            async decide(input) {
              decided.push(input)
              throw new Error('não deveria decidir')
            },
            async readReport() {
              throw new Error('não deveria ler')
            },
          },
          repository,
        })

        const [own, other] = await database.db
          .insert(extraChargeBatches)
          .values([
            {
              closedByUserId: world.userId,
              companyId: world.companyId,
              contractorId: world.contractorId,
              accessToken: `token-do-contratante-amarrado-${'0'.repeat(16)}`,
              periodEnd: '2026-08-31',
              periodStart: '2026-08-01',
            },
            {
              closedByUserId: world.userId,
              companyId: world.companyId,
              contractorId: world.otherContractorId,
              accessToken: `token-do-outro-contratante-${'1'.repeat(16)}`,
              periodEnd: '2026-08-31',
              periodStart: '2026-08-01',
            },
          ])
          .returning({ id: extraChargeBatches.id })

        const scope = await repository.resolveScope({ context: world.context })
        expect(
          await repository.isBatchWithinScope({
            batchId: own?.id ?? '',
            context: world.context,
            scope,
          }),
        ).toBe(true)

        await expect(
          useCase.decide({ batchId: other?.id ?? '', context: world.context, decisions: [] }),
        ).rejects.toBeInstanceOf(ContractorBatchNotFoundError)
        expect(decided).toEqual([])
      })
    },
  )

  /**
   * O rastro ao vivo, ponta a ponta: sem consentimento nada é gravado; com consentimento o portal lê
   * **só coordenada e hora**; e fechar a viagem apaga tudo. As três guardas da ADR-0050 §5, contra o
   * banco de verdade — porque as duas primeiras dependem de `join` e a terceira, de `delete`.
   */
  testWithPostgres('o rastro só existe com consentimento, e morre com a viagem', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seedPortal(database)
      const locations = new DrizzleTripLocationRepository(database.db)
      const record = createRecordTripLocationUseCase({ repository: locations })
      const readLocation = createReadContractorDeliveryLocationUseCase({
        locations,
        repository: new DrizzleContractorPortalRepository(database.db),
      })

      const driverId = crypto.randomUUID()
      await database.db.insert(fleetDrivers).values({
        companyId: world.companyId,
        id: driverId,
        name: 'Motorista da carga',
        taxId: '12345678909',
      })
      await database.db.insert(tripDrivers).values({
        companyId: world.companyId,
        driverId,
        driverName: 'Motorista da carga',
        driverTaxId: '12345678909',
        id: crypto.randomUUID(),
        position: 1n,
        tripId: world.tripId,
      })

      const ping = {
        companyId: world.companyId,
        driverId,
        latitude: '-21.1767000',
        longitude: '-47.8208000',
      }

      /** Sem consentimento, a viagem existe e está despachada — e mesmo assim nada é gravado. */
      expect((await record(ping)).outcome).toBe('ignored')
      expect(
        await readLocation({ accessKey: world.trackedAccessKey, context: world.context }),
      ).toBeNull()

      await locations.setConsent({ accepted: true, companyId: world.companyId, driverId })
      expect((await record(ping)).outcome).toBe('recorded')

      const seen = await readLocation({
        accessKey: world.trackedAccessKey,
        context: world.context,
      })
      expect(seen?.latitude).toBe('-21.1767000')
      expect(Object.keys(seen ?? {}).sort()).toEqual(['latitude', 'longitude', 'recordedAt'])

      /** Retirar o consentimento apaga o rastro vivo na mesma transação — não espera o fechamento. */
      await locations.setConsent({ accepted: false, companyId: world.companyId, driverId })
      expect(
        await readLocation({ accessKey: world.trackedAccessKey, context: world.context }),
      ).toBeNull()

      await locations.setConsent({ accepted: true, companyId: world.companyId, driverId })
      await record(ping)
      await locations.purgeByTrip({ companyId: world.companyId, tripId: world.tripId })

      expect(
        await database.db
          .select({ id: tripLocationPings.id })
          .from(tripLocationPings)
          .where(eq(tripLocationPings.companyId, world.companyId)),
      ).toEqual([])
    })
  })
})

type World = {
  readonly companyId: string
  readonly context: CompanyContext
  readonly contractorId: string
  readonly otherContractorId: string
  readonly trackedAccessKey: string
  readonly tripId: string
  readonly unboundContext: CompanyContext
  readonly userId: string
}

async function seedPortal(database: TestDatabase): Promise<World> {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const unboundUserId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  const unboundMembershipId = crypto.randomUUID()
  const contractorId = crypto.randomUUID()
  const otherContractorId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const tripId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()

  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db.insert(identityUsers).values([
    { id: userId, status: 'active' },
    { id: unboundUserId, status: 'active' },
  ])
  await database.db.insert(userCompanyMemberships).values([
    { companyId, id: membershipId, status: 'active', userId },
    { companyId, id: unboundMembershipId, status: 'active', userId: unboundUserId },
  ])
  await database.db.insert(contractors).values([
    { companyId, displayName: 'Spani Atacadista', id: contractorId, taxId: OWN_TAX_ID },
    { companyId, displayName: 'Outro embarcador', id: otherContractorId, taxId: OTHER_TAX_ID },
  ])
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
  await database.db.insert(trips).values({ companyId, id: tripId, status: 'dispatched', vehicleId })
  await database.db.insert(nfeImports).values({
    companyId,
    correlationId: 'correlation-portal',
    id: importId,
    idempotencyKey: 'portal',
    requestFingerprint: 'fingerprint-portal',
    requestedByUserId: userId,
    source: 'upload',
    status: 'completed',
  })

  const documents = [
    { number: '900001', taxId: OWN_TAX_ID, trip: 'linked' as const },
    { number: '900002', taxId: OWN_TAX_ID, trip: 'none' as const },
    { number: '900003', taxId: OTHER_TAX_ID, trip: 'none' as const },
    { number: '900004', taxId: OWN_TAX_ID, trip: 'released' as const },
  ]

  for (const [index, document] of documents.entries()) {
    const documentId = crypto.randomUUID()
    const xmlObjectId = crypto.randomUUID()
    await database.db.insert(storedObjects).values({
      bucket: 'integration',
      companyId,
      id: xmlObjectId,
      mimeType: 'application/xml',
      objectKey: `nfe/portal-${document.number}.xml`,
      provider: 's3',
      purpose: 'nfe_document',
      sha256: String(index + 1).repeat(64),
      sizeBytes: 100n,
      status: 'final',
    })
    await database.db.insert(nfeDocuments).values({
      accessKey: `${9 - index}${'1'.repeat(43)}`,
      authorizationProtocol: `protocol-${document.number}`,
      companyId,
      createdByUserId: userId,
      freightValue: '0.0000',
      id: documentId,
      importId,
      issuedAt: new Date(`2026-08-1${index}T06:00:00.000Z`),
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
      xmlSha256: String(index + 1).repeat(64),
    })
    await database.db.insert(nfeParticipants).values({
      companyId,
      documentId,
      id: crypto.randomUUID(),
      legalName: 'Participante',
      role: 'recipient',
      taxId: document.taxId,
    })

    if (document.trip === 'none') continue

    await database.db.insert(tripDocuments).values({
      companyId,
      id: crypto.randomUUID(),
      nfeDocumentId: documentId,
      separationStatus: 'loaded',
      tripId,
      ...(document.trip === 'released' ? { releasedAt: new Date() } : {}),
    })
  }

  return {
    companyId,
    context: {
      companyId,
      membershipId,
      roles: ['contractor'],
      userId,
    } as unknown as CompanyContext,
    contractorId,
    otherContractorId,
    trackedAccessKey: `9${'1'.repeat(43)}`,
    tripId,
    unboundContext: {
      companyId,
      membershipId: unboundMembershipId,
      roles: ['contractor'],
      userId: unboundUserId,
    } as unknown as CompanyContext,
    userId,
  }
}

/**
 * **Um banco para os quatro testes**, e cada um semeia a própria empresa. Um banco descartável por
 * teste custa uma rodada inteira de migrations cada — quatro delas seguravam o Postgres o bastante
 * para estourar o timeout de cinco segundos de suítes vizinhas, que rodam em paralelo com esta. O
 * isolamento continua real porque todo dado aqui é escopado por `company_id`, que é o que o produto
 * garante de qualquer jeito.
 */
let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_063_${crypto.randomUUID().replaceAll('-', '')}`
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
}, 60_000)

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

async function withSharedDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (shared === undefined) throw new Error('A PostgreSQL test URL is required')
  await operation(shared.database)
}
