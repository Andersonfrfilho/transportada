/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 159 T7, ADR-0070 §5-6 — a nota do motorista contra Postgres de verdade. A regra de pontos é
 * provada em `test/driver-score/*` sem banco; aqui se prova o **SQL**: o último evento por nota, o
 * recorte de canal e de janela, a ligação do motorista pelo vínculo, a exceção por CNPJ e o tenant
 * em todas as tabelas do join. Contrato com dublê passa com `where` errado — este não.
 */
import { describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { eq } from 'drizzle-orm'

import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companyDeliveryProofSettings,
  deliveryProofSettingOverrides,
} from '../../src/database/company-delivery-proof-settings.schema.js'
import {
  companies,
  deliveryClients,
  fleetDrivers,
  fleetVehicles,
  identityUsers,
  nfeDocuments,
  nfeImports,
  nfeParticipants,
  storedObjects,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import {
  tripDeliveryProofs,
  tripDocuments,
  tripStopEvents,
  tripStops,
  trips,
  type TripDeliveryProofPunctuality,
  type TripFieldChannel,
} from '../../src/database/trip.schema.js'
import { createFleetDriverScoresUseCase } from '../../src/fleet/application/fleet-driver-scores.use-case.js'
import { FleetDriverNotFoundError } from '../../src/fleet/domain/fleet.error.js'
import { DrizzleDriverScoreRepository } from '../../src/fleet/infrastructure/drizzle-driver-score.repository.js'
import { DrizzleFleetDriverRepository } from '../../src/fleet/infrastructure/drizzle-fleet-driver.repository.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const NOW = new Date('2026-09-18T12:00:00.000Z')
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const OVERRIDE_TAX_ID = '12345678000199'

type Driver = { readonly driverId: string; readonly userId: string }

type Company = {
  readonly companyId: string
  readonly stopId: string
  readonly tripId: string
  readonly userId: string
}

type DeliveryInput = {
  readonly company: Company
  readonly actorUserId: string
  readonly deliveredAgo: number
  readonly channel?: TripFieldChannel
  readonly eventHasPosition?: boolean
  readonly onBehalfOfDriverId?: string
  readonly photo?: TripDeliveryProofPunctuality
  readonly photoHasPosition?: boolean
  /** Spec 234 D5: a entrega foi tocada em `deliveredAgo` (captured_at) e recebida em `receivedAgo` (recorded_at). */
  readonly receivedAgo?: number
  readonly recipientTaxId?: string
  readonly reportedByDriverId?: string
  readonly returned?: boolean
  /** Spec 352: a parada da entrega (padrão: a da empresa) e se foi "Registrar entrega depois". */
  readonly stopId?: string
  readonly isLateRegistration?: boolean
}

describe('a nota do motorista lida do banco (spec 159 T7)', () => {
  testWithPostgres('aceite 5: late (5) + ausente há 25h (10) = 85; o resto não pesa', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const driver = await seedDriver(database, company.companyId)
      const office = company.userId
      const delivery = { actorUserId: driver.userId, company }

      const late = await seedDelivery(database, {
        ...delivery,
        deliveredAgo: 3 * DAY,
        photo: 'late',
      })
      const missing = await seedDelivery(database, { ...delivery, deliveredAgo: 25 * HOUR })
      // Spec 159 T11 (D2): o WhatsApp não será liberado agora — fica fora da nota, como o escritório.
      await seedDelivery(database, { ...delivery, channel: 'whatsapp', deliveredAgo: 26 * HOUR })
      await seedDelivery(database, { ...delivery, deliveredAgo: 3 * HOUR })
      await seedDelivery(database, { ...delivery, deliveredAgo: 91 * DAY })
      await seedDelivery(database, { ...delivery, deliveredAgo: 30 * HOUR, returned: true })
      await seedDelivery(database, {
        ...delivery,
        actorUserId: office,
        channel: 'office',
        deliveredAgo: 30 * HOUR,
        onBehalfOfDriverId: driver.driverId,
      })
      await seedDelivery(database, {
        ...delivery,
        deliveredAgo: 30 * HOUR,
        recipientTaxId: OVERRIDE_TAX_ID,
      })

      const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
        companyId: company.companyId,
        driverId: driver.driverId,
        now: NOW,
      })

      expect(result.score).toBe(85)
      expect(result.penalties.map((penalty) => [penalty.tripDocumentId, penalty.reason])).toEqual([
        [missing.tripDocumentId, 'missing_proof'],
        [late.tripDocumentId, 'late_proof'],
      ])
      expect(result.penalties[1]).toMatchObject({
        documentNumber: late.documentNumber,
        expiresAt: new Date(NOW.getTime() - 3 * DAY + 90 * DAY),
        points: 5,
      })
    })
  })

  testWithPostgres('só o último evento delivered da nota conta', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const driver = await seedDriver(database, company.companyId)
      const first = await seedDelivery(database, {
        actorUserId: driver.userId,
        company,
        deliveredAgo: 50 * HOUR,
      })
      await seedEvent(database, {
        actorUserId: driver.userId,
        company,
        deliveredAgo: 40 * HOUR,
        photo: 'on_time',
        tripDocumentId: first.tripDocumentId,
      })

      const scores = await new DrizzleDriverScoreRepository(database.db).readScores({
        companyId: company.companyId,
        driverIds: [driver.driverId],
        now: NOW,
      })

      expect(scores.get(driver.driverId)).toBe(100)
    })
  })

  testWithPostgres('vários motoristas numa chamada só, sem histórico é null', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const [penalized, punctual, idle] = await Promise.all([
        seedDriver(database, company.companyId),
        seedDriver(database, company.companyId),
        seedDriver(database, company.companyId),
      ])
      await seedDelivery(database, {
        actorUserId: penalized.userId,
        company,
        deliveredAgo: 2 * DAY,
      })
      await seedDelivery(database, {
        actorUserId: punctual.userId,
        company,
        deliveredAgo: 2 * DAY,
        photo: 'on_time',
      })

      const scores = await new DrizzleDriverScoreRepository(database.db).readScores({
        companyId: company.companyId,
        driverIds: [penalized.driverId, punctual.driverId, idle.driverId],
        now: NOW,
      })

      expect(Object.fromEntries(scores)).toEqual({
        [idle.driverId]: null,
        [penalized.driverId]: 90,
        [punctual.driverId]: 100,
      })
    })
  })

  testWithPostgres('tenant: motorista de outra empresa não é lido', async () => {
    await withDisposableDatabase(async (database) => {
      const own = await seedCompany(database)
      const other = await seedCompany(database)
      const ownDriver = await seedDriver(database, own.companyId)
      const otherDriver = await seedDriver(database, other.companyId)
      await seedDelivery(database, {
        actorUserId: ownDriver.userId,
        company: own,
        deliveredAgo: DAY * 2,
      })
      await seedDelivery(database, {
        actorUserId: otherDriver.userId,
        company: other,
        deliveredAgo: DAY * 2,
      })
      const repository = new DrizzleDriverScoreRepository(database.db)

      const scores = await repository.readScores({
        companyId: own.companyId,
        driverIds: [ownDriver.driverId, otherDriver.driverId],
        now: NOW,
      })
      const crossed = await repository.readPenalties({
        companyId: other.companyId,
        driverId: ownDriver.driverId,
        now: NOW,
      })

      expect(scores.get(ownDriver.driverId)).toBe(90)
      expect(scores.get(otherDriver.driverId)).toBeNull()
      expect(crossed).toEqual({ gains: [], penalties: [], score: null })
    })
  })

  /**
   * Spec 159 T11 (item 14): o motorista do evento é gravado nele (`reported_by_driver_id`). Desligar
   * o acesso ao app (`fleet_drivers.membership_id = null`) não apaga o histórico dele. O evento
   * antigo, sem a coluna, segue resolvido pelo vínculo — e esse some com o vínculo (limitação
   * registrada na evidência da T11).
   */
  testWithPostgres('o histórico sobrevive ao desligamento do acesso ao app', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const driver = await seedDriver(database, company.companyId)
      const recorded = await seedDelivery(database, {
        actorUserId: driver.userId,
        company,
        deliveredAgo: 25 * HOUR,
        reportedByDriverId: driver.driverId,
      })
      await seedDelivery(database, { actorUserId: driver.userId, company, deliveredAgo: 26 * HOUR })
      await database.db
        .update(fleetDrivers)
        .set({ membershipId: null })
        .where(eq(fleetDrivers.id, driver.driverId))

      const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
        companyId: company.companyId,
        driverId: driver.driverId,
        now: NOW,
      })

      expect(result.score).toBe(90)
      expect(result.penalties.map((penalty) => penalty.tripDocumentId)).toEqual([
        recorded.tripDocumentId,
      ])
    })
  })

  /**
   * Spec 159 T11 (item 7): o pré-filtro por motorista acha a nota pela entrega dele, mas o "último
   * evento" continua sendo o da nota — se o escritório refez a baixa depois, ela sai da nota dele.
   */
  testWithPostgres('última entrega do escritório tira a nota do motorista', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const driver = await seedDriver(database, company.companyId)
      const delivery = await seedDelivery(database, {
        actorUserId: driver.userId,
        company,
        deliveredAgo: 50 * HOUR,
        reportedByDriverId: driver.driverId,
      })
      await seedEvent(database, {
        actorUserId: company.userId,
        channel: 'office',
        company,
        deliveredAgo: 40 * HOUR,
        onBehalfOfDriverId: driver.driverId,
        tripDocumentId: delivery.tripDocumentId,
      })

      const scores = await new DrizzleDriverScoreRepository(database.db).readScores({
        companyId: company.companyId,
        driverIds: [driver.driverId],
        now: NOW,
      })

      expect(scores.get(driver.driverId)).toBeNull()
    })
  })

  /** Spec 159 T11 (D1): sem retroatividade — só entra a entrega a partir da ativação da nota. */
  testWithPostgres('entrega anterior à ativação da nota não conta', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const driver = await seedDriver(database, company.companyId)
      await database.db
        .update(companyDeliveryProofSettings)
        .set({ scoreEffectiveSince: new Date(NOW.getTime() - 2 * DAY) })
        .where(eq(companyDeliveryProofSettings.companyId, company.companyId))
      const delivery = { actorUserId: driver.userId, company }
      await seedDelivery(database, { ...delivery, deliveredAgo: 3 * DAY })
      const counted = await seedDelivery(database, { ...delivery, deliveredAgo: 30 * HOUR })

      const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
        companyId: company.companyId,
        driverId: driver.driverId,
        now: NOW,
      })

      expect(result.score).toBe(90)
      expect(result.penalties.map((penalty) => penalty.tripDocumentId)).toEqual([
        counted.tripDocumentId,
      ])
    })
  })

  /** Spec 234 D5 (CA4): o prazo de "ausente" conta do recebimento da entrega, não do toque. */
  testWithPostgres(
    'entrega tocada há 30 h e recebida há 1 h, sem foto: ainda não penaliza',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database)
        const driver = await seedDriver(database, company.companyId)
        await seedDelivery(database, {
          actorUserId: driver.userId,
          company,
          deliveredAgo: 30 * HOUR,
          receivedAgo: HOUR,
        })

        const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
          companyId: company.companyId,
          driverId: driver.driverId,
          now: NOW,
        })

        expect(result.penalties).toEqual([])
        expect(result.score).toBe(100)
      })
    },
  )

  testWithPostgres(
    'entrega tocada e recebida há 30 h, sem foto: missing_proof (espelho)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database)
        const driver = await seedDriver(database, company.companyId)
        const delivered = await seedDelivery(database, {
          actorUserId: driver.userId,
          company,
          deliveredAgo: 30 * HOUR,
          receivedAgo: 30 * HOUR,
        })

        const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
          companyId: company.companyId,
          driverId: driver.driverId,
          now: NOW,
        })

        expect(result.score).toBe(90)
        expect(result.penalties.map((penalty) => [penalty.tripDocumentId, penalty.reason])).toEqual(
          [[delivered.tripDocumentId, 'missing_proof']],
        )
      })
    },
  )

  /** Spec 159 T8, aceite 6: a ficha da frota lê a nota do banco e dá 404 para motorista alheio. */
  testWithPostgres('frota: a listagem traz a nota e a ficha de outra empresa é 404', async () => {
    await withDisposableDatabase(async (database) => {
      const own = await seedCompany(database)
      const other = await seedCompany(database)
      const ownDriver = await seedDriver(database, own.companyId)
      const otherDriver = await seedDriver(database, other.companyId)
      await seedDelivery(database, {
        actorUserId: ownDriver.userId,
        company: own,
        deliveredAgo: 2 * DAY,
      })
      const drivers = new DrizzleFleetDriverRepository(database.db)
      const useCase = createFleetDriverScoresUseCase({
        clock: () => NOW,
        drivers,
        listDrivers: (input) =>
          drivers.list({ companyId: input.context.companyId, cursor: null, limit: input.limit }),
        scores: new DrizzleDriverScoreRepository(database.db),
      })
      const context = { companyId: own.companyId, userId: own.userId }

      const page = await useCase.list({ context, cursor: null, limit: 25 })
      const sheet = await useCase.read({ context, driverId: ownDriver.driverId })
      const crossed = useCase.read({ context, driverId: otherDriver.driverId })

      expect(page.items.map((driver) => [driver.id, driver.score])).toEqual([
        [ownDriver.driverId, 90],
      ])
      expect(sheet.score).toBe(90)
      expect(sheet.penalties.map((penalty) => penalty.reason)).toEqual(['missing_proof'])
      await expect(crossed).rejects.toBeInstanceOf(FleetDriverNotFoundError)
    })
  })
})

/** Spec 352: os testes de penalidade rodam com ganhos zerados; o bloco da 352 liga os padrões de fábrica. */
const GAINS_OFF = {
  appDeliveryBonusPoints: 0,
  orderedFlowBonusPoints: 0,
  punctualPhotoBonusPoints: 0,
  whatsappPunctualPhotoBonusPoints: 0,
} as const
const GAINS_DEFAULT = {
  appDeliveryBonusPoints: 1,
  orderedFlowBonusPoints: 1,
  punctualPhotoBonusPoints: 1,
  whatsappPunctualPhotoBonusPoints: 1,
} as const

async function seedCompany(
  database: TestDatabase,
  gains: typeof GAINS_OFF | typeof GAINS_DEFAULT = GAINS_OFF,
): Promise<Company> {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const tripId = crypto.randomUUID()
  const stopId = crypto.randomUUID()

  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db.insert(userCompanyMemberships).values({ companyId, status: 'active', userId })
  // Spec 159 T11 (D1): a ativação da nota bem antes das entregas semeadas — o corte tem teste próprio.
  await database.db.insert(companyDeliveryProofSettings).values({
    ...gains,
    companyId,
    photo: 'required',
    scoreEffectiveSince: new Date(NOW.getTime() - 200 * DAY),
  })
  // Spec 218 RF-C2: o override agora tem FK de verdade para `delivery_clients`.
  await database.db
    .insert(deliveryClients)
    .values({ companyId, status: 'active', taxId: OVERRIDE_TAX_ID })
  await database.db
    .insert(deliveryProofSettingOverrides)
    .values({ companyId, photo: 'optional', taxId: OVERRIDE_TAX_ID })
  const vehicleId = crypto.randomUUID()
  await database.db.insert(fleetVehicles).values({
    companyId,
    id: vehicleId,
    plate: 'GCQ8E47',
    role: 'traction',
    state: 'SP',
    vehicleType: 'tractor_unit',
  })
  await database.db.insert(trips).values({ companyId, id: tripId, status: 'dispatched', vehicleId })
  await database.db.insert(tripStops).values({
    addressKey: '3550308|01001000|100',
    companyId,
    id: stopId,
    label: 'Centro, 100',
    sequence: 1n,
    tripId,
  })

  return { companyId, stopId, tripId, userId }
}

async function seedDriver(database: TestDatabase, companyId: string): Promise<Driver> {
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  const driverId = crypto.randomUUID()

  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: membershipId, status: 'active', userId })
  await database.db.insert(fleetDrivers).values({
    companyId,
    id: driverId,
    membershipId,
    name: 'Motorista',
    taxId: String(Math.floor(Math.random() * 1e11)).padStart(11, '0'),
  })

  return { driverId, userId }
}

const POSITION = { latitude: '-23.5500000', longitude: '-46.6300000' } as const

describe('foto com posição e entrega sem posição não pesa como longe (spec 351)', () => {
  async function readScoreOf(
    database: TestDatabase,
    company: Company,
    driverId: string,
  ): Promise<number | null> {
    const scores = await new DrizzleDriverScoreRepository(database.db).readScores({
      companyId: company.companyId,
      driverIds: [driverId],
      now: NOW,
    })

    return scores.get(driverId) ?? null
  }

  testWithPostgres('histórico gravado como away: sem posição na entrega, não pesa', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const driver = await seedDriver(database, company.companyId)
      const delivery = { actorUserId: driver.userId, company, deliveredAgo: 2 * DAY }
      await seedDelivery(database, { ...delivery, photo: 'away', photoHasPosition: true })
      await seedDelivery(database, { ...delivery, photo: 'late_and_away', photoHasPosition: true })

      // away vira on_time (0) e late_and_away vira late (5 do padrão)
      expect(await readScoreOf(database, company, driver.driverId)).toBe(95)
    })
  })

  testWithPostgres(
    'o away segue pesando sem posição na foto ou com posição na entrega',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database)
        const driver = await seedDriver(database, company.companyId)
        const delivery = { actorUserId: driver.userId, company, deliveredAgo: 2 * DAY }
        await seedDelivery(database, { ...delivery, photo: 'away' })
        await seedDelivery(database, {
          ...delivery,
          photo: 'away',
          photoHasPosition: true,
          eventHasPosition: true,
        })

        expect(await readScoreOf(database, company, driver.driverId)).toBe(90)
      })
    },
  )

  testWithPostgres('as penalidades do painel seguem a mesma leitura', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const driver = await seedDriver(database, company.companyId)
      await seedDelivery(database, {
        actorUserId: driver.userId,
        company,
        deliveredAgo: 2 * DAY,
        photo: 'away',
        photoHasPosition: true,
      })

      const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
        companyId: company.companyId,
        driverId: driver.driverId,
        now: NOW,
      })

      expect(result).toMatchObject({ penalties: [], score: 100 })
    })
  })
})

describe('a nota do motorista ganha pontos no banco (spec 352)', () => {
  async function seedStop(
    database: TestDatabase,
    company: Company,
    sequence: bigint,
  ): Promise<string> {
    const stopId = crypto.randomUUID()
    await database.db.insert(tripStops).values({
      addressKey: `3550308|01001000|${sequence}`,
      companyId: company.companyId,
      id: stopId,
      label: `Centro, ${sequence}`,
      sequence,
      tripId: company.tripId,
    })

    return stopId
  }

  async function seedStopStep(
    database: TestDatabase,
    input: {
      readonly actorUserId: string
      readonly company: Company
      readonly kind: 'arrived' | 'departed'
      readonly recordedTogether: boolean
      readonly stopId: string
    },
  ): Promise<void> {
    await database.db.insert(tripStopEvents).values({
      actorUserId: input.actorUserId,
      channel: 'driver_app',
      companyId: input.company.companyId,
      kind: input.kind,
      recordedTogether: input.recordedTogether,
      stopId: input.stopId,
    })
  }

  async function readGains(
    database: TestDatabase,
    company: Company,
    driverId: string,
  ): Promise<ReadonlyMap<string, readonly string[]>> {
    const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
      companyId: company.companyId,
      driverId,
      now: NOW,
    })
    const byDocument = new Map<string, string[]>()
    for (const gain of result.gains) {
      byDocument.set(gain.tripDocumentId, [
        ...(byDocument.get(gain.tripDocumentId) ?? []),
        gain.kind,
      ])
    }

    return new Map([...byDocument].map(([key, kinds]) => [key, kinds.sort()]))
  }

  testWithPostgres(
    'o fluxo na ordem exige chegada real e nenhuma etapa marcada junto',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database, GAINS_DEFAULT)
        const driver = await seedDriver(database, company.companyId)
        const base = {
          actorUserId: driver.userId,
          company,
          deliveredAgo: 2 * HOUR,
          photo: 'on_time' as const,
        }

        const inOrderStop = await seedStop(database, company, 2n)
        await seedStopStep(database, {
          ...base,
          kind: 'departed',
          recordedTogether: false,
          stopId: inOrderStop,
        })
        await seedStopStep(database, {
          ...base,
          kind: 'arrived',
          recordedTogether: false,
          stopId: inOrderStop,
        })
        const inOrder = await seedDelivery(database, {
          ...base,
          photoHasPosition: true,
          stopId: inOrderStop,
        })

        const togetherStop = await seedStop(database, company, 3n)
        await seedStopStep(database, {
          ...base,
          kind: 'arrived',
          recordedTogether: true,
          stopId: togetherStop,
        })
        const together = await seedDelivery(database, {
          ...base,
          photoHasPosition: true,
          stopId: togetherStop,
        })

        const mixedStop = await seedStop(database, company, 4n)
        await seedStopStep(database, {
          ...base,
          kind: 'departed',
          recordedTogether: true,
          stopId: mixedStop,
        })
        await seedStopStep(database, {
          ...base,
          kind: 'arrived',
          recordedTogether: false,
          stopId: mixedStop,
        })
        const mixed = await seedDelivery(database, {
          ...base,
          photoHasPosition: true,
          stopId: mixedStop,
        })

        const noArrivalStop = await seedStop(database, company, 5n)
        const noArrival = await seedDelivery(database, {
          ...base,
          photoHasPosition: true,
          stopId: noArrivalStop,
        })

        const lateStop = await seedStop(database, company, 6n)
        await seedStopStep(database, {
          ...base,
          kind: 'arrived',
          recordedTogether: false,
          stopId: lateStop,
        })
        const lateRegistration = await seedDelivery(database, {
          ...base,
          isLateRegistration: true,
          photoHasPosition: true,
          stopId: lateStop,
        })

        const gains = await readGains(database, company, driver.driverId)

        expect(gains.get(inOrder.tripDocumentId)).toEqual([
          'app_delivery',
          'ordered_flow',
          'punctual_photo',
        ])
        expect(gains.get(together.tripDocumentId)).toEqual(['app_delivery', 'punctual_photo'])
        expect(gains.get(mixed.tripDocumentId)).toEqual(['app_delivery', 'punctual_photo'])
        expect(gains.get(noArrival.tripDocumentId)).toEqual(['app_delivery', 'punctual_photo'])
        expect(gains.get(lateRegistration.tripDocumentId)).toEqual([
          'app_delivery',
          'punctual_photo',
        ])
      })
    },
  )

  testWithPostgres('foto pontual sem posição não rende o bônus de foto', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database, GAINS_DEFAULT)
      const driver = await seedDriver(database, company.companyId)
      const delivery = await seedDelivery(database, {
        actorUserId: driver.userId,
        company,
        deliveredAgo: 2 * HOUR,
        photo: 'on_time',
      })

      const gains = await readGains(database, company, driver.driverId)

      expect(gains.get(delivery.tripDocumentId)).toEqual(['app_delivery'])
    })
  })

  testWithPostgres('o ganho compensa a penalidade e o detalhamento traz os dois', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database, GAINS_DEFAULT)
      const driver = await seedDriver(database, company.companyId)
      const base = { actorUserId: driver.userId, company, deliveredAgo: 2 * HOUR }
      await seedDelivery(database, { ...base, photo: 'late', photoHasPosition: true })
      await seedDelivery(database, { ...base, photo: 'late', photoHasPosition: true })
      await seedDelivery(database, { ...base, photo: 'on_time', photoHasPosition: true })

      const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
        companyId: company.companyId,
        driverId: driver.driverId,
        now: NOW,
      })

      // 100 − 2 × 5 + (3 entregas do app + 1 foto pontual) = 94
      expect(result.penalties).toHaveLength(2)
      expect(result.gains).toHaveLength(4)
      expect(result.score).toBe(94)
    })
  })

  testWithPostgres('WhatsApp só ganha pela foto pontual com posição e nunca penaliza', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database, GAINS_DEFAULT)
      const driver = await seedDriver(database, company.companyId)
      const base = {
        actorUserId: driver.userId,
        channel: 'whatsapp' as const,
        company,
        deliveredAgo: 2 * HOUR,
        reportedByDriverId: driver.driverId,
      }
      const punctual = await seedDelivery(database, {
        ...base,
        photo: 'on_time',
        photoHasPosition: true,
      })
      const late = await seedDelivery(database, { ...base, photo: 'late', photoHasPosition: true })
      const noPosition = await seedDelivery(database, { ...base, photo: 'on_time' })
      await seedDelivery(database, { ...base, deliveredAgo: 40 * HOUR })
      const appDelivery = await seedDelivery(database, {
        actorUserId: driver.userId,
        company,
        deliveredAgo: 3 * HOUR,
        photo: 'on_time',
        photoHasPosition: true,
      })

      const repository = new DrizzleDriverScoreRepository(database.db)
      const result = await repository.readPenalties({
        companyId: company.companyId,
        driverId: driver.driverId,
        now: NOW,
      })
      const gains = await readGains(database, company, driver.driverId)

      expect(result.penalties).toEqual([])
      expect(gains.get(punctual.tripDocumentId)).toEqual(['whatsapp_punctual_photo'])
      expect(gains.get(late.tripDocumentId)).toBeUndefined()
      expect(gains.get(noPosition.tripDocumentId)).toBeUndefined()
      expect(gains.get(appDelivery.tripDocumentId)).toEqual(['app_delivery', 'punctual_photo'])
    })
  })

  testWithPostgres('só entrega pelo WhatsApp não cria nota', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database, GAINS_DEFAULT)
      const driver = await seedDriver(database, company.companyId)
      await seedDelivery(database, {
        actorUserId: driver.userId,
        channel: 'whatsapp',
        company,
        deliveredAgo: 2 * HOUR,
        photo: 'on_time',
        photoHasPosition: true,
        reportedByDriverId: driver.driverId,
      })

      const result = await new DrizzleDriverScoreRepository(database.db).readPenalties({
        companyId: company.companyId,
        driverId: driver.driverId,
        now: NOW,
      })

      expect(result).toEqual({ gains: [], penalties: [], score: null })
    })
  })
})

/** Uma nota vinculada e entregue — o evento `delivered` e, se pedida, a foto com a pontualidade. */
async function seedDelivery(
  database: TestDatabase,
  input: DeliveryInput,
): Promise<{ readonly documentNumber: string; readonly tripDocumentId: string }> {
  const { companyId, tripId, stopId } = input.company
  const documentNumber = String(Math.floor(Math.random() * 1e8))
  const nfeDocumentId = await seedNfeDocument(database, {
    company: input.company,
    documentNumber,
    recipientTaxId: input.recipientTaxId ?? '',
  })
  const tripDocumentId = crypto.randomUUID()
  await database.db.insert(tripDocuments).values({
    companyId,
    deliveredAt: new Date(NOW.getTime() - input.deliveredAgo),
    id: tripDocumentId,
    nfeDocumentId,
    returnReason: input.returned === true ? 'recusada' : null,
    separationStatus: input.returned === true ? 'returned' : 'delivered',
    stopId: input.stopId ?? stopId,
    tripId,
  })
  await seedEvent(database, { ...input, tripDocumentId })

  return { documentNumber, tripDocumentId }
}

async function seedEvent(
  database: TestDatabase,
  input: DeliveryInput & { readonly tripDocumentId: string },
): Promise<void> {
  const eventId = crypto.randomUUID()
  const at = new Date(NOW.getTime() - input.deliveredAgo)
  await database.db.insert(tripStopEvents).values({
    actorUserId: input.actorUserId,
    channel: input.channel ?? 'driver_app',
    companyId: input.company.companyId,
    ...(input.receivedAgo === undefined ? {} : { capturedAt: at }),
    createdAt: at,
    id: eventId,
    kind: 'delivered',
    lateRegistration: input.isLateRegistration === true,
    ...(input.eventHasPosition === true
      ? { latitude: POSITION.latitude, locationState: 'captured', longitude: POSITION.longitude }
      : {}),
    onBehalfOfDriverId: input.onBehalfOfDriverId ?? null,
    recordedAt: input.receivedAgo === undefined ? at : new Date(NOW.getTime() - input.receivedAgo),
    reportedByDriverId: input.reportedByDriverId ?? null,
    stopId: input.stopId ?? input.company.stopId,
    tripDocumentId: input.tripDocumentId,
  })
  if (input.photo === undefined) return

  const objectId = await seedStoredObject(database, input.company.companyId)
  await database.db.insert(tripDeliveryProofs).values({
    actorUserId: input.actorUserId,
    companyId: input.company.companyId,
    kind: 'photo',
    ...(input.photoHasPosition === true ? { ...POSITION, locationState: 'captured' as const } : {}),
    objectId,
    punctuality: input.photo,
    stopEventId: eventId,
  })
}

async function seedStoredObject(database: TestDatabase, companyId: string): Promise<string> {
  const id = crypto.randomUUID()
  await database.db.insert(storedObjects).values({
    bucket: 'integration',
    companyId,
    id,
    mimeType: 'image/jpeg',
    objectKey: `proof/${id}.jpg`,
    provider: 's3',
    purpose: 'delivery_proof',
    sha256: id.replaceAll('-', '').padEnd(64, '0'),
    sizeBytes: 100n,
    status: 'final',
  })

  return id
}

async function seedNfeDocument(
  database: TestDatabase,
  input: {
    readonly company: Company
    readonly documentNumber: string
    readonly recipientTaxId: string
  },
): Promise<string> {
  const { companyId, userId } = input.company
  const importId = crypto.randomUUID()
  const documentId = crypto.randomUUID()
  const xmlObjectId = crypto.randomUUID()
  const sha = documentId.replaceAll('-', '').padEnd(64, '0')

  await database.db.insert(storedObjects).values({
    bucket: 'integration',
    companyId,
    id: xmlObjectId,
    mimeType: 'application/xml',
    objectKey: `nfe/driver-score-${documentId}.xml`,
    provider: 's3',
    purpose: 'nfe_document',
    sha256: sha,
    sizeBytes: 100n,
    status: 'final',
  })
  await database.db.insert(nfeImports).values({
    companyId,
    correlationId: `correlation-${documentId}`,
    id: importId,
    idempotencyKey: `driver-score-${documentId}`,
    requestFingerprint: `fingerprint-${documentId}`,
    requestedByUserId: userId,
    source: 'upload',
    status: 'completed',
  })
  await database.db.insert(nfeDocuments).values({
    accessKey: `${input.documentNumber}`.padStart(44, '3'),
    authorizationProtocol: `protocol-${documentId}`,
    companyId,
    createdByUserId: userId,
    freightValue: '0.0000',
    id: documentId,
    importId,
    issuedAt: new Date('2026-06-01T06:00:00.000Z'),
    model: '55',
    number: input.documentNumber,
    operationNature: 'Venda',
    operationType: '1',
    productsValue: '10000.0000',
    series: '1',
    source: 'upload',
    status: 'authorized',
    totalValue: '10000.0000',
    xmlObjectId,
    xmlSha256: sha,
  })
  await database.db.insert(nfeParticipants).values({
    companyId,
    documentId,
    legalName: 'Destinatario',
    role: 'recipient',
    taxId: input.recipientTaxId === '' ? null : input.recipientTaxId,
  })

  return documentId
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_157',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) => createDrizzleProvider({ connection: connectionString }),
    operation,
  })
}
