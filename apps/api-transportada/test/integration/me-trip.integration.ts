/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 057, T017 — **a prova da D2**. A viagem inteira é executada pelos casos de uso e pelos
 * repositórios que as rotas expõem, contra Postgres de verdade, e **sem browser nenhum**. Se um dia
 * esta suíte precisar de um para passar, a regra de viagem vazou para a tela e a decisão está
 * quebrada.
 *
 * É também a única verificação que exercita o SQL: contrato com dublê passa com `where` errado, e
 * `where` errado num filtro de tenant é o defeito que ninguém vê até alguém ver a viagem de outra
 * empresa.
 */
import { describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { eq } from 'drizzle-orm'

import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service.js'
import {
  companyDeliveryProofSettings,
  deliveryProofSettingContractorOverrides,
  deliveryProofSettingOverrides,
} from '../../src/database/company-delivery-proof-settings.schema.js'
import {
  companies,
  contractors,
  deliveryClients,
  fleetDrivers,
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
import {
  companyOccurrenceTypeContractorOverrides,
  companyOccurrenceTypes,
  tripDeliveryProofs,
  tripDispatchSnapshots,
  tripDocuments,
  tripDrivers,
  tripStatusEvents,
  tripStopEvents,
  tripStopOccurrences,
  tripStops,
  trips,
} from '../../src/database/trip.schema.js'
import { attachDeliveryProof } from '../../src/trips/application/attach-delivery-proof.use-case.js'
import { reviewCanhotoProof } from '../../src/trips/application/review-canhoto-proof.use-case.js'
import { DrizzleCanhotoReviewUnitOfWork } from '../../src/trips/infrastructure/drizzle-canhoto-review.repository.js'
import { dispatchDriverTrip } from '../../src/trips/application/dispatch-driver-trip.use-case.js'
import { dispatchTrip } from '../../src/trips/application/dispatch-trip.use-case.js'
import type { EventLocationStampColumns } from '../../src/trips/domain/event-location-stamp.types.js'
import { TRIP_FIELD_CHANNELS } from '../../src/trips/domain/trip-field-channel.constant.js'
import { PROOF_PUNCTUALITY } from '../../src/trips/domain/delivery-proof-punctuality.policy.js'
import {
  FIELD_TRIP_STEP,
  startFieldTrip,
} from '../../src/trips/application/start-field-trip.use-case.js'
import { DrizzleTripRouteRepository } from '../../src/trips/infrastructure/drizzle-trip-route.repository.js'
import { DrizzleDeliveryProofRepository } from '../../src/trips/infrastructure/drizzle-delivery-proof.repository.js'
import { findCurrentDriverTrip } from '../../src/trips/application/find-current-driver-trip.use-case.js'
import {
  reportDocumentDelivery,
  reportDocumentReturn,
} from '../../src/trips/application/report-document-delivery.use-case.js'
import { reportStopArrival } from '../../src/trips/application/report-stop-arrival.use-case.js'
import { reportStopOccurrence } from '../../src/trips/application/report-stop-occurrence.use-case.js'
import { DrizzleDriverScoreRepository } from '../../src/fleet/infrastructure/drizzle-driver-score.repository.js'
import { DrizzleCurrentDriverTripRepository } from '../../src/trips/infrastructure/drizzle-current-driver-trip.repository.js'
import { DrizzleDriverFieldReportUnitOfWork } from '../../src/trips/infrastructure/drizzle-driver-field-report.repository.js'
import { DrizzleTripRepository } from '../../src/trips/infrastructure/drizzle-trip.repository.js'
import { listDeliveryProofs } from '../../src/trips/infrastructure/delivery-proof-read.support.js'
import { listTripTimeline } from '../../src/trips/infrastructure/trip-timeline.query.js'
import { buildFieldOccurrenceType } from '../fixtures/field-occurrence-type.fixture.js'
import { companyOccurrenceTypeContractors } from '../../src/database/occurrence-type-contractor.schema.js'
import { listFieldOccurrenceTypes } from '../../src/trips/application/list-field-occurrence-types.use-case.js'
import { TripDocumentNotFoundError } from '../../src/trips/domain/trip.error.js'
import { listOccurrenceTypes } from '../../src/trips/infrastructure/delivery-proof-read.support.js'
import {
  findDocumentOccurrenceSubject,
  readNoteContractorIds,
} from '../../src/trips/infrastructure/document-occurrence-subject.query.js'
import { listOccurrenceTypesForNote } from '../../src/trips/infrastructure/occurrence-types-for-note.query.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const NOW = new Date('2026-08-26T13:00:00.000Z')
const LOCATION = {
  accuracyMeters: '12.50',
  capturedAt: '2026-08-26T12:59:58.000Z',
  latitude: '-23.5505199',
  longitude: '-46.6333094',
} as const

type World = {
  readonly companyId: string
  readonly documentIds: readonly string[]
  readonly driverId: string
  readonly membershipId: string
  /** Spec 218 RF-C3: o id de `nfe_documents`, na mesma ordem de `documentIds` — o override por
   *  contratante casa pelo emitente da NF-e, não pela linha do romaneio (`tripDocuments.id`). */
  readonly nfeDocumentIds: readonly string[]
  readonly stopIds: readonly string[]
  readonly tripId: string
  readonly userId: string
}

describe('a viagem no bolso do motorista (spec 057 T017)', () => {
  testWithPostgres('executa a viagem inteira pelas rotas de domínio, sem browser', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedDispatchedTrip(database)
      const reads = new DrizzleCurrentDriverTripRepository(database.db)
      const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
      const context = {
        actorUserId: world.userId,
        companyId: world.companyId,
        driverId: world.driverId,
      }

      // 1. O motorista abre o app e o servidor diz qual é a viagem dele
      const opened = await findCurrentDriverTrip({
        companyId: world.companyId,
        membershipId: world.membershipId,
        now: NOW,
        repository: reads,
        scores: new DrizzleDriverScoreRepository(database.db),
      })
      expect(opened.isRegisteredDriver).toBe(true)
      expect(opened.trips).toHaveLength(1)
      expect(opened.trips[0]?.vehiclePlate).toBe('GCQ8E47')
      /** A data vem do banco, não de literal do teste: é o `created_at` da linha da viagem. */
      expect(opened.trips[0]?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/u)
      expect(opened.trips[0]?.stops.map((stop) => stop.sequence)).toEqual([1, 2])
      expect(opened.trips[0]?.stops[0]?.documents).toHaveLength(2)
      /**
       * Spec 065 D1b: a entrega urbana não tem CT-e nem MDF-e, então a NF-e é o único documento
       * daquela carga — e é com a chave que a portaria confere e o fiscal consulta.
       */
      // A ordem é a do vínculo — estável, porque o conferente lê o romaneio de cima para baixo
      expect(opened.trips[0]?.stops[0]?.documents.map((entry) => entry.number)).toEqual(['1', '2'])
      expect(opened.trips[0]?.stops[0]?.documents[0]).toMatchObject({
        accessKey: `1${'1'.repeat(43)}`,
        // Spec 193 D6/D14: o modo de quem recebeu resolvido por nota e o nome do botão rápido
        deliveryProof: { receivedBy: 'optional' },
        number: '1',
        recipientDisplayName: 'Destinatario 1',
        recipientIsCompany: true,
        recipientName: 'Destinatario 1',
        series: '1',
        volumeCount: '0',
      })

      /**
       * Spec 109 D3: o plano dizia que a primeira parada seria às 12h20 e o motorista chega às 13h.
       * A segunda parada tem de andar os mesmos 40 minutos — a conta acontece em SQL
       * (`make_interval`), e é contra o banco que ela se prova.
       */
      const plannedFirstArrival = new Date(NOW.getTime() - 40 * 60 * 1_000)
      await database.db
        .update(tripStops)
        .set({ estimatedArrivalAt: plannedFirstArrival })
        .where(eq(tripStops.id, world.stopIds[0] ?? ''))
      const plannedSecondArrival = new Date(NOW.getTime() + 60 * 60 * 1_000)
      await database.db
        .update(tripStops)
        .set({ estimatedArrivalAt: plannedSecondArrival })
        .where(eq(tripStops.id, world.stopIds[1] ?? ''))

      // 2. Cheguei na primeira parada — a saída é marcada junto (spec 294) e a viagem sai de `dispatched`
      await reportStopArrival({
        ...context,
        idempotencyKey: 'chegada-1',
        location: LOCATION,
        now: NOW,
        stopId: world.stopIds[0] ?? '',
        unitOfWork,
      })
      expect(await readTripStatus(database, world.tripId)).toBe('on_delivery_route')

      /**
       * Spec 158 T4 (lacuna da T3): a chegada na primeira parada leva `dispatched` adiante — desde a
       * spec 294 pela saída marcada junto (`on_delivery_route`) — canal/autoria de
       * `deriveFieldAuthorship` (motorista: `driver_app`, sem `onBehalfOfDriverId`) e
       * `occurred_at` igual ao `now` do caso de uso (ADR-0068 §"Consequências").
       */
      const [arrivalStatusEvent] = await database.db
        .select()
        .from(tripStatusEvents)
        .where(eq(tripStatusEvents.tripId, world.tripId))
      expect(arrivalStatusEvent).toMatchObject({
        actorUserId: world.userId,
        channel: 'driver_app',
        fromStatus: 'dispatched',
        onBehalfOfDriverId: null,
        toStatus: 'on_delivery_route',
      })
      expect(arrivalStatusEvent?.occurredAt.toISOString()).toBe(NOW.toISOString())

      const [shiftedSecond] = await database.db
        .select({ estimatedArrivalAt: tripStops.estimatedArrivalAt })
        .from(tripStops)
        .where(eq(tripStops.id, world.stopIds[1] ?? ''))
      expect(
        ((shiftedSecond?.estimatedArrivalAt?.getTime() ?? 0) - plannedSecondArrival.getTime()) /
          60_000,
      ).toBe(40)
      /** ⚠️ A parada que acabou de ser marcada **não** se move: o real dela é a hora da chegada. */
      const [visitedFirst] = await database.db
        .select({ estimatedArrivalAt: tripStops.estimatedArrivalAt })
        .from(tripStops)
        .where(eq(tripStops.id, world.stopIds[0] ?? ''))
      expect(visitedFirst?.estimatedArrivalAt?.toISOString()).toBe(
        plannedFirstArrival.toISOString(),
      )

      // 3. Entreguei as duas notas: a última fecha a parada, e só ela
      const firstDelivery = await reportDocumentDelivery({
        ...context,
        documentId: world.documentIds[0] ?? '',
        idempotencyKey: 'entrega-1',
        location: LOCATION,
        now: NOW,
        unitOfWork,
      })
      expect(firstDelivery).toMatchObject({ stopCompleted: false, tripCompleted: false })

      const secondDelivery = await reportDocumentDelivery({
        ...context,
        documentId: world.documentIds[1] ?? '',
        idempotencyKey: 'entrega-2',
        location: null,
        now: NOW,
        unitOfWork,
      })
      expect(secondDelivery).toMatchObject({ stopCompleted: true, tripCompleted: false })

      // 4. Deu problema na segunda parada, e a ocorrência não impede nada
      await reportStopArrival({
        ...context,
        idempotencyKey: 'chegada-2',
        location: null,
        now: NOW,
        stopId: world.stopIds[1] ?? '',
        unitOfWork,
      })
      await reportStopOccurrence({
        ...context,
        attachmentObjectId: null,
        description: 'Duas horas na fila da doca',
        distanceMeters: null,
        documentId: world.documentIds[2] ?? '',
        idempotencyKey: 'ocorrencia-1',
        kind: 'long_wait',
        stopId: world.stopIds[1] ?? '',
        unitOfWork,
      })

      // 5. Não entreguei a última: a parada fecha do mesmo jeito, e a viagem fecha atrás dela
      const returned = await reportDocumentReturn({
        ...context,
        documentId: world.documentIds[2] ?? '',
        idempotencyKey: 'retorno-1',
        location: null,
        now: NOW,
        reason: 'establishment_closed',
        unitOfWork,
      })
      expect(returned).toMatchObject({ stopCompleted: true, tripCompleted: true })
      expect(await readTripStatus(database, world.tripId)).toBe('completed')

      /**
       * Spec 158 T4 (lacuna da T3): a devolução que fecha a última parada conclui a viagem por
       * `completeTripIfSettled` (report-document-delivery.use-case.ts), com o `from` real e
       * `occurred_at` igual ao `now` do caso de uso. Spec 156 T15 M4 (ADR-0058 §3): a entrega da
       * primeira nota já tinha adiantado a viagem para `on_delivery_route` — este motorista nunca
       * tocou em "iniciar trajeto", e a baixa de campo passa a derivar o passo, como o barracão fazia.
       */
      const [completionStatusEvent] = await database.db
        .select()
        .from(tripStatusEvents)
        .where(eq(tripStatusEvents.toStatus, 'completed'))
      expect(completionStatusEvent).toMatchObject({
        actorUserId: world.userId,
        channel: 'driver_app',
        fromStatus: 'on_delivery_route',
        onBehalfOfDriverId: null,
        toStatus: 'completed',
      })
      expect(completionStatusEvent?.occurredAt.toISOString()).toBe(NOW.toISOString())

      // 6. O que ficou gravado: a coordenada onde havia, e nada onde não havia
      const events = await database.db
        .select()
        .from(tripStopEvents)
        .where(eq(tripStopEvents.companyId, world.companyId))
      // Duas chegadas, duas entregas e um retorno, mais as duas saídas marcadas junto (spec 294)
      expect(events).toHaveLength(7)
      expect(events.filter((event) => event.latitude !== null)).toHaveLength(2)
      expect(events.filter((event) => event.kind === 'returned')).toHaveLength(1)
      // Spec 159 T11: o motorista que reportou fica no evento, não só no vínculo da conta
      expect(
        events
          .filter((event) => event.kind !== 'arrived' && event.kind !== 'departed')
          .map((event) => event.reportedByDriverId),
      ).toEqual([world.driverId, world.driverId, world.driverId])

      const occurrences = await database.db
        .select()
        .from(tripStopOccurrences)
        .where(eq(tripStopOccurrences.companyId, world.companyId))
      expect(occurrences).toHaveLength(1)
      expect(occurrences[0]?.kind).toBe('long_wait')

      // A nota da ocorrência foi **devolvida**, e a ocorrência continua lá: os dois fatos convivem
      const [returnedDocument] = await database.db
        .select()
        .from(tripDocuments)
        .where(eq(tripDocuments.id, world.documentIds[2] ?? ''))
      expect(returnedDocument?.separationStatus).toBe('returned')
      expect(returnedDocument?.returnReason).toBe('establishment_closed')
    })
  })

  /** A garantia inteira do modo offline, contra o banco: o reenvio não vira uma segunda chegada. */
  testWithPostgres('o reenvio da fila offline não duplica o que já foi reportado', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedDispatchedTrip(database)
      const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
      const input = {
        actorUserId: world.userId,
        companyId: world.companyId,
        driverId: world.driverId,
        idempotencyKey: 'a-mesma-chave-do-aparelho',
        location: LOCATION,
        now: NOW,
        stopId: world.stopIds[0] ?? '',
        unitOfWork,
      }

      const first = await reportStopArrival(input)
      const second = await reportStopArrival(input)
      const third = await reportStopArrival(input)

      expect(second.id).toBe(first.id)
      expect(third.id).toBe(first.id)
      const events = await database.db
        .select()
        .from(tripStopEvents)
        .where(eq(tripStopEvents.companyId, world.companyId))
      // Spec 294: a chegada e a saída marcada junto; o reenvio não grava mais nenhuma.
      expect(events).toHaveLength(2)

      /** Spec 158 T4: repetir a chegada não grava um segundo `trip_status_events`. */
      const statusEvents = await database.db
        .select()
        .from(tripStatusEvents)
        .where(eq(tripStatusEvents.tripId, world.tripId))
      expect(statusEvents).toHaveLength(1)
      expect(statusEvents[0]).toMatchObject({
        fromStatus: 'dispatched',
        toStatus: 'on_delivery_route',
      })
    })
  })

  /**
   * Spec 159 T5 (ADR-0070 §2-6): `/proof` classifica a pontualidade da foto contra o Postgres de
   * verdade — a query de `findDeliveryContext` (join `trip_stop_events`+`trip_stops`) e a de
   * `resolveProofPunctualitySettings` são o que um contrato com dublê não prova.
   */
  testWithPostgres(
    'a foto classifica pontualidade contra a posição da entrega (spec 159)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        await database.db
          .insert(companyDeliveryProofSettings)
          .values({ companyId: world.companyId, photo: 'required' })
        const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
        const deliveryProofRepository = new DrizzleDeliveryProofRepository(
          database.db,
          'test-bucket',
        )
        let objectCounter = 0
        const storage = {
          store: async () => ({ sha256: `${(objectCounter += 1)}`.padStart(64, '0') }),
        }
        const context = {
          actorUserId: world.userId,
          companyId: world.companyId,
          driverId: world.driverId,
        }

        await reportStopArrival({
          ...context,
          idempotencyKey: 'chegada-para-a-foto',
          location: LOCATION,
          now: NOW,
          stopId: world.stopIds[0] ?? '',
          unitOfWork,
        })

        // A parada não tem coordenada própria (não geocodificada) — a referência é a da entrega.
        await reportDocumentDelivery({
          ...context,
          documentId: world.documentIds[0] ?? '',
          idempotencyKey: 'entrega-para-a-foto',
          location: LOCATION,
          now: NOW,
          unitOfWork,
        })

        const onTime = await attachDeliveryProof({
          actorUserId: world.userId,
          companyId: world.companyId,
          documentId: world.documentIds[0] ?? '',
          driverId: world.driverId,
          newObjectId: () => crypto.randomUUID(),
          newProofId: () => crypto.randomUUID(),
          now: new Date(NOW.getTime() + 5 * 60 * 1000),
          repository: deliveryProofRepository,
          sealDocument: () => Promise.reject(new Error('DOCUMENT_MUST_NOT_BE_SEALED_HERE')),
          storage,
          upload: {
            attachmentKey: '',
            bytes: new Uint8Array([1, 2, 3]),
            capturedAt: new Date(NOW.getTime() + 5 * 60 * 1000),
            kind: 'photo',
            mimeType: 'image/jpeg',
            position: { latitude: LOCATION.latitude, longitude: LOCATION.longitude },
            receiverDocument: '',
            receiverName: '',
          },
        })
        expect(onTime.punctuality).toBe(PROOF_PUNCTUALITY.onTime)

        const [savedOnTime] = await database.db
          .select({
            latitude: tripDeliveryProofs.latitude,
            punctuality: tripDeliveryProofs.punctuality,
          })
          .from(tripDeliveryProofs)
          .where(eq(tripDeliveryProofs.id, onTime.id))
        expect(savedOnTime?.punctuality).toBe(PROOF_PUNCTUALITY.onTime)
        expect(savedOnTime?.latitude).toBe(LOCATION.latitude)

        // A segunda nota: entrega sem foto ainda, depois foto tardia e longe.
        await reportDocumentDelivery({
          ...context,
          documentId: world.documentIds[1] ?? '',
          idempotencyKey: 'entrega-2-para-a-foto',
          location: LOCATION,
          now: NOW,
          unitOfWork,
        })

        const lateAndAway = await attachDeliveryProof({
          actorUserId: world.userId,
          companyId: world.companyId,
          documentId: world.documentIds[1] ?? '',
          driverId: world.driverId,
          newObjectId: () => crypto.randomUUID(),
          newProofId: () => crypto.randomUUID(),
          now: new Date(NOW.getTime() + 3 * 60 * 60 * 1000),
          repository: deliveryProofRepository,
          sealDocument: () => Promise.reject(new Error('DOCUMENT_MUST_NOT_BE_SEALED_HERE')),
          storage,
          upload: {
            attachmentKey: '',
            bytes: new Uint8Array([1, 2, 3]),
            capturedAt: new Date(NOW.getTime() + 3 * 60 * 60 * 1000),
            kind: 'photo',
            mimeType: 'image/jpeg',
            position: { latitude: '-22.0000000', longitude: '-43.0000000' },
            receiverDocument: '',
            receiverName: '',
          },
        })
        expect(lateAndAway.punctuality).toBe(PROOF_PUNCTUALITY.lateAndAway)
      })
    },
  )

  /**
   * Emenda 2026-09-25 da ADR-0070 §4: a referência do raio é a posição da baixa, não o pino de
   * `geocoded_addresses`. A parada ganha um pino a ~360 km da entrega: a foto tirada onde a baixa
   * aconteceu continua pontual, e a tirada em cima do pino conta como longe.
   */
  testWithPostgres(
    'o pino geocodificado da parada não é a referência do raio da foto (ADR-0070)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        const stopPin = { latitude: '-22.9068467', longitude: '-43.1728965' } as const
        await database.db.insert(geocodedAddresses).values({
          addressKey: '3550308|01001000|100',
          latitude: stopPin.latitude,
          longitude: stopPin.longitude,
          precision: 'rooftop',
          source: 'manual',
        })
        await database.db
          .insert(companyDeliveryProofSettings)
          .values({ companyId: world.companyId, photo: 'required' })
        const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
        const repository = new DrizzleDeliveryProofRepository(database.db, 'test-bucket')
        const storage = { store: async () => ({ sha256: '0'.repeat(64) }) }
        const context = {
          actorUserId: world.userId,
          companyId: world.companyId,
          driverId: world.driverId,
        }
        const photoTakenAt = new Date(NOW.getTime() + 5 * 60 * 1000)
        const attachPhotoAt = (
          documentId: string,
          position: { readonly latitude: string; readonly longitude: string },
        ) =>
          attachDeliveryProof({
            actorUserId: world.userId,
            companyId: world.companyId,
            documentId,
            driverId: world.driverId,
            newObjectId: () => crypto.randomUUID(),
            newProofId: () => crypto.randomUUID(),
            now: photoTakenAt,
            repository,
            sealDocument: () => Promise.reject(new Error('DOCUMENT_MUST_NOT_BE_SEALED_HERE')),
            storage,
            upload: {
              attachmentKey: '',
              bytes: new Uint8Array([1, 2, 3]),
              capturedAt: photoTakenAt,
              kind: 'photo',
              mimeType: 'image/jpeg',
              position,
              receiverDocument: '',
              receiverName: '',
            },
          })

        const deliver = (documentId: string, idempotencyKey: string) =>
          reportDocumentDelivery({
            ...context,
            documentId,
            idempotencyKey,
            location: LOCATION,
            now: NOW,
            unitOfWork,
          })
        await reportStopArrival({
          ...context,
          idempotencyKey: 'chegada-com-pino',
          location: LOCATION,
          now: NOW,
          stopId: world.stopIds[0] ?? '',
          unitOfWork,
        })
        await deliver(world.documentIds[0] ?? '', 'entrega-com-pino-1')
        await deliver(world.documentIds[1] ?? '', 'entrega-com-pino-2')

        const atDelivery = await attachPhotoAt(world.documentIds[0] ?? '', {
          latitude: LOCATION.latitude,
          longitude: LOCATION.longitude,
        })
        const atStopPin = await attachPhotoAt(world.documentIds[1] ?? '', stopPin)

        expect(atDelivery.punctuality).toBe(PROOF_PUNCTUALITY.onTime)
        expect(atStopPin.punctuality).toBe(PROOF_PUNCTUALITY.away)
      })
    },
  )

  /**
   * Spec 218 RF-C3, P3/P4: o comprovante efetivo resolve em 3 camadas — geral, contratante
   * (emitente da nota) e destinatário, com o destinatário vencendo quando os dois se aplicam.
   * Contra Postgres de verdade porque a junção nova (emitente → `contractors`) é SQL próprio.
   */
  testWithPostgres(
    'o override de contratante muda o comprovante efetivo, e o destinatário o vence (spec 218)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        await database.db
          .insert(companyDeliveryProofSettings)
          .values({ companyId: world.companyId, photo: 'optional' })

        const emitterTaxId = '22333444000155'
        const contractorId = crypto.randomUUID()
        await database.db.insert(nfeParticipants).values({
          companyId: world.companyId,
          documentId: world.nfeDocumentIds[0] ?? '',
          id: crypto.randomUUID(),
          legalName: 'Distribuidora Alfa',
          role: 'emitter',
          taxId: emitterTaxId,
        })
        await database.db
          .insert(contractors)
          .values({ companyId: world.companyId, id: contractorId, taxId: emitterTaxId })
        await database.db
          .insert(deliveryProofSettingContractorOverrides)
          .values({ companyId: world.companyId, contractorId, photo: 'required' })

        const reads = new DrizzleCurrentDriverTripRepository(database.db)
        const readSnapshot = () =>
          findCurrentDriverTrip({
            companyId: world.companyId,
            membershipId: world.membershipId,
            now: NOW,
            repository: reads,
            scores: new DrizzleDriverScoreRepository(database.db),
          })

        const beforeRecipientOverride = await readSnapshot()
        const overriddenDocument = beforeRecipientOverride.trips[0]?.stops[0]?.documents.find(
          (entry) => entry.id === world.documentIds[0],
        )
        const plainDocument = beforeRecipientOverride.trips[0]?.stops[0]?.documents.find(
          (entry) => entry.id === world.documentIds[1],
        )
        // A nota do contratante Alfa (P3) resolve `required`; a nota irmã, sem emitente
        // cadastrado como contratante, segue a geral (`optional`).
        expect(overriddenDocument?.deliveryProof.photo).toBe('required')
        expect(plainDocument?.deliveryProof.photo).toBe('optional')

        // P4: exceção de destinatário, quando presente, vence a de contratante na mesma nota.
        const recipientTaxId = '11222333000181'
        await database.db.insert(deliveryClients).values({
          companyId: world.companyId,
          displayName: 'Mercado Central',
          status: 'active',
          taxId: recipientTaxId,
        })
        await database.db
          .insert(deliveryProofSettingOverrides)
          .values({ companyId: world.companyId, photo: 'off', taxId: recipientTaxId })

        const afterRecipientOverride = await readSnapshot()
        const withBothOverrides = afterRecipientOverride.trips[0]?.stops[0]?.documents.find(
          (entry) => entry.id === world.documentIds[0],
        )
        expect(withBothOverrides?.deliveryProof.photo).toBe('off')
      })
    },
  )

  /**
   * Spec 218 RF-B2 (follow-up): o `attachmentMode` do tipo de ocorrência de nota também resolve em
   * 3 camadas por documento, igual ao comprovante acima — e o tipo de parada (`flow: 'stop'`) não
   * entra na lista, porque não tem um contratante/destinatário único para resolver contra.
   */
  testWithPostgres(
    'o override de contratante muda o attachmentMode do tipo de ocorrência da nota (spec 218 follow-up)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)

        const documentOccurrenceTypeId = crypto.randomUUID()
        await database.db.insert(companyOccurrenceTypes).values({
          active: true,
          attachmentMode: 'optional',
          companyId: world.companyId,
          flow: 'document',
          id: documentOccurrenceTypeId,
          name: 'Avaria parcial',
          notifies: false,
          redeliveryPolicy: 'allowed',
          stage: 'delivery',
        })
        const stopOccurrenceTypeId = crypto.randomUUID()
        await database.db.insert(companyOccurrenceTypes).values({
          active: true,
          attachmentMode: 'optional',
          companyId: world.companyId,
          flow: 'stop',
          id: stopOccurrenceTypeId,
          name: 'Endereço não encontrado',
          notifies: false,
          redeliveryPolicy: 'allowed',
          stage: 'delivery',
        })

        const emitterTaxId = '22333444000155'
        const contractorId = crypto.randomUUID()
        await database.db.insert(nfeParticipants).values({
          companyId: world.companyId,
          documentId: world.nfeDocumentIds[0] ?? '',
          id: crypto.randomUUID(),
          legalName: 'Distribuidora Alfa',
          role: 'emitter',
          taxId: emitterTaxId,
        })
        await database.db
          .insert(contractors)
          .values({ companyId: world.companyId, id: contractorId, taxId: emitterTaxId })
        await database.db.insert(companyOccurrenceTypeContractorOverrides).values({
          attachmentMode: 'required',
          companyId: world.companyId,
          contractorId,
          occurrenceTypeId: documentOccurrenceTypeId,
        })

        const reads = new DrizzleCurrentDriverTripRepository(database.db)
        const snapshot = await findCurrentDriverTrip({
          companyId: world.companyId,
          membershipId: world.membershipId,
          now: NOW,
          repository: reads,
          scores: new DrizzleDriverScoreRepository(database.db),
        })

        const overriddenDocument = snapshot.trips[0]?.stops[0]?.documents.find(
          (entry) => entry.id === world.documentIds[0],
        )
        const plainDocument = snapshot.trips[0]?.stops[0]?.documents.find(
          (entry) => entry.id === world.documentIds[1],
        )

        // A nota do contratante Alfa resolve `required`; a nota irmã, sem contratante, segue a
        // geral do tipo (`optional`) — e nenhum dos dois traz o tipo de parada na lista. As notas do
        // cenário não têm produto: o valor pago, de escopo `item`, cai na ocorrência (spec 247 T4.6).
        expect(overriddenDocument?.occurrenceTypes).toEqual([
          buildFieldOccurrenceType({
            attachmentMode: 'required',
            declaredAmountScope: 'occurrence',
            id: documentOccurrenceTypeId,
            name: 'Avaria parcial',
          }),
        ])
        expect(plainDocument?.occurrenceTypes).toEqual([
          buildFieldOccurrenceType({
            attachmentMode: 'optional',
            declaredAmountScope: 'occurrence',
            id: documentOccurrenceTypeId,
            name: 'Avaria parcial',
          }),
        ])
      })
    },
  )

  /**
   * Spec 270 (ADR-0107, D4/D5): o tipo `listed` só aparece na nota da contratante da lista — o retrato
   * lê a contratante de cada nota no servidor. A nota sem contratante cadastrada recebe só o geral.
   * Contra Postgres de verdade porque a junção emitente → `contractors` é SQL próprio.
   */
  testWithPostgres(
    'o tipo restrito a contratantes só aparece na nota da contratante da lista (spec 270)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        const { generalTypeId, listedTypeId, contractorId } = await seedScopedTypes(database, world)

        const reads = new DrizzleCurrentDriverTripRepository(database.db)
        const snapshot = await findCurrentDriverTrip({
          companyId: world.companyId,
          membershipId: world.membershipId,
          now: NOW,
          repository: reads,
          scores: new DrizzleDriverScoreRepository(database.db),
        })

        const documents = snapshot.trips[0]?.stops[0]?.documents ?? []
        const scopedDocument = documents.find((entry) => entry.id === world.documentIds[0])
        const plainDocument = documents.find((entry) => entry.id === world.documentIds[1])
        expect(scopedDocument?.occurrenceTypes?.map((type) => type.id).toSorted()).toEqual(
          [generalTypeId, listedTypeId].toSorted(),
        )
        expect(plainDocument?.occurrenceTypes?.map((type) => type.id)).toEqual([generalTypeId])
        expect(contractorId).toBeString()
        for (const type of [
          ...(scopedDocument?.occurrenceTypes ?? []),
          ...(plainDocument?.occurrenceTypes ?? []),
        ]) {
          expect(Object.keys(type)).not.toContain('contractorScope')
          expect(Object.keys(type)).not.toContain('contractorIds')
          expect(Object.keys(type)).not.toContain('contractors')
        }
      })
    },
  )

  /**
   * Spec 270 (D5, R4, R6): a contratante de cada nota do pedido lida em uma consulta; a nota de outra
   * empresa é 404; a lista do escritório oferece a interseção; o galpão confere a viagem da nota.
   */
  testWithPostgres(
    'as listas do escritório e do galpão leem a contratante da nota no servidor (spec 270)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        const { contractorId, generalTypeId, listedTypeId } = await seedScopedTypes(database, world)
        const [scopedDocument, plainDocument] = world.documentIds as [string, string]

        expect(
          await readNoteContractorIds(database.db, {
            companyId: world.companyId,
            documentIds: [scopedDocument, plainDocument],
          }),
        ).toEqual([contractorId, null])
        expect(
          await readNoteContractorIds(database.db, { companyId: world.companyId, documentIds: [] }),
        ).toEqual([null])
        const otherCompany = await captureError(() =>
          readNoteContractorIds(database.db, {
            companyId: crypto.randomUUID(),
            documentIds: [scopedDocument],
          }),
        )
        expect(otherCompany).toBeInstanceOf(TripDocumentNotFoundError)

        const repository = {
          listOccurrenceTypes: (query: { readonly companyId: string }) =>
            listOccurrenceTypes(database.db, query),
        }
        const idsFor = async (noteContractorIds: readonly (null | string)[]) =>
          (
            await listFieldOccurrenceTypes({
              companyId: world.companyId,
              moment: 'office',
              noteContractorIds,
              repository,
            })
          )
            .map((type) => type.id)
            .toSorted()
        expect(await idsFor([contractorId])).toEqual([generalTypeId, listedTypeId].toSorted())
        expect(await idsFor([contractorId, null])).toEqual([generalTypeId])

        expect(
          await findDocumentOccurrenceSubject(database.db, {
            companyId: world.companyId,
            documentId: scopedDocument,
            tripId: world.tripId,
          }),
        ).toMatchObject({ contractorId })
        expect(
          await findDocumentOccurrenceSubject(database.db, {
            companyId: world.companyId,
            documentId: scopedDocument,
            tripId: crypto.randomUUID(),
          }),
        ).toBeNull()

        const whatsapp = await listOccurrenceTypesForNote(database.db, {
          companyId: world.companyId,
          documentId: plainDocument,
        })
        expect(whatsapp.map((type) => type.id)).toEqual([generalTypeId])
        const withoutNote = await listOccurrenceTypesForNote(database.db, {
          companyId: world.companyId,
        })
        expect(withoutNote.map((type) => type.id)).toEqual([generalTypeId])
      })
    },
  )

  /**
   * Spec 159 T6, ADR-0070 §1: `/deliver` responde `proofPending`, e o snapshot mostra o mesmo aviso
   * por documento até a foto chegar — nunca recusando a entrega. Contra Postgres de verdade porque
   * a leitura do snapshot é SQL próprio (`listDeliveryPhotoPresence`).
   */
  testWithPostgres(
    'proofPending avisa sem bloquear, no /deliver e no snapshot (spec 159)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        await database.db
          .insert(companyDeliveryProofSettings)
          // Spec 159 T11 (D1): a nota vale desde antes do NOW fixo desta suíte.
          .values({
            companyId: world.companyId,
            photo: 'required',
            scoreEffectiveSince: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
          })
        const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
        const deliveryProofRepository = new DrizzleDeliveryProofRepository(
          database.db,
          'test-bucket',
        )
        const reads = new DrizzleCurrentDriverTripRepository(database.db)
        const context = {
          actorUserId: world.userId,
          companyId: world.companyId,
          driverId: world.driverId,
        }
        const resolveProofSettings = (settings: { companyId: string; documentId: string }) =>
          deliveryProofRepository.resolveProofFieldSettings(settings)

        await reportStopArrival({
          ...context,
          idempotencyKey: 'chegada-proof-pending',
          location: LOCATION,
          now: NOW,
          stopId: world.stopIds[0] ?? '',
          unitOfWork,
        })

        // 1. Entrega sem foto: aceita de qualquer jeito, e avisa que a foto ainda não chegou.
        const delivery = await reportDocumentDelivery({
          ...context,
          documentId: world.documentIds[0] ?? '',
          idempotencyKey: 'entrega-proof-pending',
          location: LOCATION,
          now: NOW,
          resolveProofSettings,
          unitOfWork,
        })
        expect(delivery.proofPending).toBe(true)

        const beforePhoto = await findCurrentDriverTrip({
          companyId: world.companyId,
          membershipId: world.membershipId,
          now: NOW,
          repository: reads,
          scores: new DrizzleDriverScoreRepository(database.db),
        })
        const documentBeforePhoto = beforePhoto.trips[0]?.stops[0]?.documents.find(
          (entry) => entry.id === world.documentIds[0],
        )
        expect(documentBeforePhoto?.proofPending).toBe(true)
        /**
         * Spec 159 RF2/RF8 (T7): a entrega com foto obrigatória acabou de acontecer — conta para a
         * nota (sai de `null`), mas ainda está dentro das `missingAfterHours`: nenhuma penalidade.
         */
        expect(beforePhoto.score).toBe(100)

        // 2. A foto chega em lote, depois — e o aviso some, sem ninguém ter recusado nada.
        let objectCounter = 0
        await attachDeliveryProof({
          actorUserId: world.userId,
          companyId: world.companyId,
          documentId: world.documentIds[0] ?? '',
          driverId: world.driverId,
          newObjectId: () => crypto.randomUUID(),
          newProofId: () => crypto.randomUUID(),
          now: NOW,
          repository: deliveryProofRepository,
          sealDocument: () => Promise.reject(new Error('DOCUMENT_MUST_NOT_BE_SEALED_HERE')),
          storage: { store: async () => ({ sha256: `${(objectCounter += 1)}`.padStart(64, '0') }) },
          upload: {
            attachmentKey: '',
            bytes: new Uint8Array([1, 2, 3]),
            capturedAt: NOW,
            kind: 'photo',
            mimeType: 'image/jpeg',
            position: { latitude: LOCATION.latitude, longitude: LOCATION.longitude },
            receiverDocument: '',
            receiverName: '',
          },
        })

        const afterPhoto = await findCurrentDriverTrip({
          companyId: world.companyId,
          membershipId: world.membershipId,
          now: NOW,
          repository: reads,
          scores: new DrizzleDriverScoreRepository(database.db),
        })
        const documentAfterPhoto = afterPhoto.trips[0]?.stops[0]?.documents.find(
          (entry) => entry.id === world.documentIds[0],
        )
        expect(documentAfterPhoto?.proofPending).toBe(false)

        // 3. A segunda nota da mesma parada, ainda não entregue: nunca pendente antes da entrega.
        const pendingBeforeDelivery = afterPhoto.trips[0]?.stops[0]?.documents.find(
          (entry) => entry.id === world.documentIds[1],
        )
        expect(pendingBeforeDelivery?.proofPending).toBe(false)
      })
    },
  )

  /**
   * Spec 244 D2: quem entregou como motorista e hoje só tem `trip.read` (ajudante) não recebe a fila
   * de fotos — o POST do comprovante pede `trip.report`; a conta que pode reportar a recebe como antes.
   */
  testWithPostgres('a pendência de foto só chega a quem pode reportar (spec 244)', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedDispatchedTrip(database)
      await database.db
        .insert(companyDeliveryProofSettings)
        .values({ companyId: world.companyId, photo: 'required' })
      const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
      const reads = new DrizzleCurrentDriverTripRepository(database.db)
      const context = {
        actorUserId: world.userId,
        companyId: world.companyId,
        driverId: world.driverId,
      }
      for (const [index, stopId] of world.stopIds.entries()) {
        await reportStopArrival({
          confirmOutOfOrder: true, // chega em todas as paradas sem baixar nenhuma
          ...context,
          idempotencyKey: `chegada-sem-resto-${String(index)}`,
          location: null,
          now: NOW,
          stopId,
          unitOfWork,
        })
      }
      for (const [index, documentId] of world.documentIds.entries()) {
        await reportDocumentDelivery({
          ...context,
          documentId,
          idempotencyKey: `entrega-sem-resto-${String(index)}`,
          location: null,
          now: NOW,
          unitOfWork,
        })
      }
      const ask = (canReportProofs: boolean) =>
        findCurrentDriverTrip({
          canReportProofs,
          companyId: world.companyId,
          membershipId: world.membershipId,
          now: new Date(),
          repository: reads,
          scores: new DrizzleDriverScoreRepository(database.db),
        })

      const withReport = await ask(true)
      const withoutReport = await ask(false)

      expect(withReport.pendingProofs.length).toBeGreaterThan(0)
      expect(withoutReport.pendingProofs).toEqual([])
      expect(withoutReport.trips.map((trip) => trip.id)).toEqual(
        withReport.trips.map((trip) => trip.id),
      )
      expect(withoutReport.isRegisteredDriver).toBe(true)
    })
  })

  /**
   * Spec 159 T11 (ALTO 1): a última entrega conclui a viagem, que sai de `trips` — e as fotos
   * obrigatórias que faltam continuam listadas em `pendingProofs`, e o `/proof` ainda as aceita.
   */
  testWithPostgres(
    'a última entrega conclui a viagem e a pendente continua listada (spec 159 T11)',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        await database.db
          .insert(companyDeliveryProofSettings)
          .values({ companyId: world.companyId, photo: 'required' })
        const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
        const reads = new DrizzleCurrentDriverTripRepository(database.db)
        const context = {
          actorUserId: world.userId,
          companyId: world.companyId,
          driverId: world.driverId,
        }
        const readSnapshot = () =>
          findCurrentDriverTrip({
            companyId: world.companyId,
            membershipId: world.membershipId,
            now: new Date(),
            repository: reads,
            scores: new DrizzleDriverScoreRepository(database.db),
          })

        for (const [index, stopId] of world.stopIds.entries()) {
          await reportStopArrival({
            confirmOutOfOrder: true, // chega em todas as paradas sem baixar nenhuma
            ...context,
            idempotencyKey: `chegada-pendente-${String(index)}`,
            location: null,
            now: NOW,
            stopId,
            unitOfWork,
          })
        }
        const [firstDocumentId = '', secondDocumentId = '', lastDocumentId = ''] = world.documentIds
        await reportDocumentDelivery({
          ...context,
          documentId: firstDocumentId ?? '',
          idempotencyKey: 'entrega-pendente-1',
          location: null,
          now: NOW,
          unitOfWork,
        })
        await reportDocumentReturn({
          ...context,
          documentId: secondDocumentId ?? '',
          idempotencyKey: 'retorno-pendente-2',
          location: null,
          now: NOW,
          reason: 'establishment_closed',
          unitOfWork,
        })
        const last = await reportDocumentDelivery({
          ...context,
          documentId: lastDocumentId ?? '',
          idempotencyKey: 'entrega-pendente-3',
          location: null,
          now: NOW,
          unitOfWork,
        })
        expect(last.tripCompleted).toBe(true)

        const afterCompletion = await readSnapshot()
        // Spec 225: a concluída fica na lista pela janela, com o status real — é o que o app lê.
        expect(afterCompletion.trips.map((trip) => trip.status)).toEqual(['completed'])
        expect(afterCompletion.pendingProofs.map((proof) => proof.documentId).sort()).toEqual(
          [firstDocumentId, lastDocumentId].sort(),
        )
        expect(
          afterCompletion.pendingProofs.find((proof) => proof.documentId === lastDocumentId),
        ).toMatchObject({
          deliveryProof: { photo: 'required', receivedBy: 'optional' },
          documentNumber: '3',
          documentSeries: '1',
          recipientDisplayName: 'Destinatario 3',
          recipientIsCompany: true,
          recipientName: 'Destinatario 3',
          tripId: world.tripId,
          tripStatus: 'completed',
        })

        // O `/proof` alcança a viagem concluída, e a nota sai da lista.
        await attachDeliveryProof({
          ...context,
          documentId: lastDocumentId ?? '',
          newObjectId: () => crypto.randomUUID(),
          newProofId: () => crypto.randomUUID(),
          now: new Date(),
          repository: new DrizzleDeliveryProofRepository(database.db, 'test-bucket'),
          sealDocument: () => Promise.reject(new Error('DOCUMENT_MUST_NOT_BE_SEALED_HERE')),
          storage: { store: async () => ({ sha256: 'f'.repeat(64) }) },
          upload: {
            attachmentKey: 'foto-depois-de-concluir',
            bytes: new Uint8Array([1, 2, 3]),
            capturedAt: undefined,
            kind: 'photo',
            mimeType: 'image/jpeg',
            position: undefined,
            receiverDocument: '',
            receiverName: '',
          },
        })
        const afterPhoto = await readSnapshot()
        expect(afterPhoto.pendingProofs.map((proof) => proof.documentId)).toEqual([firstDocumentId])

        // Spec 220 RF29: recusado o canhoto, a nota volta para a fila — com o motivo visível.
        await reviewCanhotoProof({
          actorUserId: world.userId,
          channel: 'person',
          command: { action: 'reject', reason: 'illegible' },
          companyId: world.companyId,
          correlationId: 'recusa-do-canhoto',
          documentId: lastDocumentId ?? '',
          ipAddress: '203.0.113.7',
          tripId: world.tripId,
          unitOfWork: new DrizzleCanhotoReviewUnitOfWork(database.db),
        })
        const afterRejection = await readSnapshot()
        expect(afterRejection.pendingProofs.map((proof) => proof.documentId).sort()).toEqual(
          [firstDocumentId, lastDocumentId].sort(),
        )
        expect(
          afterRejection.pendingProofs.find((proof) => proof.documentId === lastDocumentId)
            ?.canhotoRejection,
        ).toEqual({ reason: 'illegible' })

        // O motorista de outra empresa não vê a pendência deste (tenant).
        const other = await seedDriverOnly(database)
        const otherSnapshot = await findCurrentDriverTrip({
          companyId: other.companyId,
          membershipId: other.membershipId,
          now: new Date(),
          repository: reads,
          scores: new DrizzleDriverScoreRepository(database.db),
        })
        expect(otherSnapshot.pendingProofs).toEqual([])
      })
    },
  )

  /**
   * O filtro de tenant, exercitado: o motorista da outra empresa **não** enxerga esta viagem, e a
   * parada dela não é alcançável por ele. Contrato com dublê passaria com o `where` errado.
   */
  testWithPostgres('a viagem de uma empresa não alcança o motorista de outra', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedDispatchedTrip(database)
      const stranger = await seedDriverOnly(database)
      const reads = new DrizzleCurrentDriverTripRepository(database.db)
      const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')

      const opened = await findCurrentDriverTrip({
        companyId: stranger.companyId,
        membershipId: stranger.membershipId,
        now: NOW,
        repository: reads,
        scores: new DrizzleDriverScoreRepository(database.db),
      })
      expect(opened).toEqual({
        isRegisteredDriver: true,
        pendingProofs: [],
        registeredPix: null,
        score: null,
        trips: [],
      })

      const attempt = reportStopArrival({
        actorUserId: stranger.userId,
        companyId: stranger.companyId,
        driverId: stranger.driverId,
        idempotencyKey: 'tentativa',
        location: null,
        now: NOW,
        stopId: world.stopIds[0] ?? '',
        unitOfWork,
      })

      await expect(attempt).rejects.toThrow()
    })
  })

  /**
   * Spec 199: a coordenada da parada mora em `geocoded_addresses`, casada pela `address_key` —
   * `trip_stops.latitude/longitude` existem e nunca são escritas (spec 079 T009). Sem esta leitura a
   * distância até a parada no app do motorista (spec 082 D2) nunca aparece.
   */
  testWithPostgres(
    'a parada geocodificada chega com coordenada, e a sem pino chega vazia',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        await database.db.insert(geocodedAddresses).values({
          addressKey: '3550308|01001000|100',
          latitude: '-23.5503099',
          longitude: '-46.6342009',
          precision: 'rooftop',
          source: 'manual',
        })

        const opened = await findCurrentDriverTrip({
          companyId: world.companyId,
          membershipId: world.membershipId,
          now: NOW,
          repository: new DrizzleCurrentDriverTripRepository(database.db),
          scores: new DrizzleDriverScoreRepository(database.db),
        })

        const stops = opened.trips[0]?.stops ?? []
        expect(stops.map((stop) => stop.id)).toEqual([...world.stopIds])
        expect(stops[0]).toMatchObject({ latitude: '-23.5503099', longitude: '-46.6342009' })
        expect(stops[1]).toMatchObject({ latitude: null, longitude: null })
      })
    },
  )

  /**
   * Spec 082 D9 / ADR-0058: o motorista vinculado abre a porta do despacho. O congelamento do
   * roteiro e a idempotência são os mesmos do escritório — muda só quem chama.
   */
  testWithPostgres('o motorista despacha a própria viagem, e só a própria', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedPlannedTrip(database)
      const stranger = await seedDriverOnly(database)
      const reads = new DrizzleCurrentDriverTripRepository(database.db)
      const routeRepository = new DrizzleTripRouteRepository(database.db)
      const dispatch = (input: {
        readonly actorUserId: string
        readonly locationStamp: EventLocationStampColumns
        readonly tripId: string
      }) =>
        dispatchTrip({
          actorUserId: input.actorUserId,
          channel: TRIP_FIELD_CHANNELS.driverApp,
          companyId: world.companyId,
          locationStamp: input.locationStamp,
          repository: routeRepository,
          tripId: input.tripId,
        })

      // A viagem em `route_planned` aparece na tela do motorista — é onde mora "Iniciar trajeto"
      const opened = await findCurrentDriverTrip({
        companyId: world.companyId,
        membershipId: world.membershipId,
        now: NOW,
        repository: reads,
        scores: new DrizzleDriverScoreRepository(database.db),
      })
      expect(opened.trips.map((trip) => trip.status)).toEqual(['route_planned'])

      // Outro vínculo (mesmo com cadastro de motorista) → 403, sem transição tentada
      const foreign = dispatchDriverTrip({
        actorUserId: stranger.userId,
        companyId: stranger.companyId,
        dispatch,
        driverId: stranger.driverId,
        linkage: reads,
        location: null,
        tripId: world.tripId,
      })
      await expect(foreign).rejects.toMatchObject({ code: 'TRIP_NOT_OF_DRIVER', status: 403 })
      expect(await readTripStatus(database, world.tripId)).toBe('route_planned')

      // O próprio vínculo despacha, e o roteiro congela em snapshot
      const first = await dispatchDriverTrip({
        actorUserId: world.userId,
        companyId: world.companyId,
        dispatch,
        driverId: world.driverId,
        linkage: reads,
        location: null,
        tripId: world.tripId,
      })
      expect(first).toEqual({ tripStatus: 'dispatched' })
      expect(await countDispatchSnapshots(database, world.companyId)).toBe(1)

      // Repetido → unchanged: mesmo status, e nenhum segundo congelamento
      const second = await dispatchDriverTrip({
        actorUserId: world.userId,
        companyId: world.companyId,
        dispatch,
        driverId: world.driverId,
        linkage: reads,
        location: null,
        tripId: world.tripId,
      })
      expect(second).toEqual({ tripStatus: 'dispatched' })
      expect(await countDispatchSnapshots(database, world.companyId)).toBe(1)
    })
  })

  testWithPostgres('fora de route_planned o despacho do motorista é 409', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedPlannedTrip(database, { status: 'draft' })
      const reads = new DrizzleCurrentDriverTripRepository(database.db)
      const routeRepository = new DrizzleTripRouteRepository(database.db)

      const attempt = dispatchDriverTrip({
        actorUserId: world.userId,
        companyId: world.companyId,
        dispatch: (input) =>
          dispatchTrip({
            actorUserId: input.actorUserId,
            channel: TRIP_FIELD_CHANNELS.driverApp,
            companyId: world.companyId,
            locationStamp: input.locationStamp,
            repository: routeRepository,
            tripId: input.tripId,
          }),
        driverId: world.driverId,
        linkage: reads,
        location: null,
        tripId: world.tripId,
      })

      await expect(attempt).rejects.toMatchObject({
        code: 'STATE_TRANSITION_NOT_ALLOWED',
        status: 409,
      })
    })
  })

  /**
   * Spec 149 (ADR-0065) / ADR-0058 §4: o ajudante tem a linha em `trip_drivers`, mas não o papel —
   * ele não despacha e não conta a carga nem inicia o trajeto pelo PWA. Contra Postgres de verdade,
   * para provar o `where` do papel, não só o dublê.
   */
  testWithPostgres('ajudante da mesma tripulação não despacha nem começa a viagem', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedPlannedTrip(database)
      const helperId = crypto.randomUUID()
      await database.db.insert(fleetDrivers).values({
        canActAsHelper: true,
        companyId: world.companyId,
        id: helperId,
        name: 'Ajudante de Campo',
        taxId: '33333333333',
      })
      await database.db.insert(tripDrivers).values({
        companyId: world.companyId,
        driverId: helperId,
        driverName: 'Ajudante de Campo',
        driverTaxId: '33333333333',
        position: 2n,
        role: 'helper',
        tripId: world.tripId,
      })
      const reads = new DrizzleCurrentDriverTripRepository(database.db)
      const routeRepository = new DrizzleTripRouteRepository(database.db)
      const dispatch = (input: {
        readonly actorUserId: string
        readonly locationStamp: EventLocationStampColumns
        readonly tripId: string
      }) =>
        dispatchTrip({
          actorUserId: input.actorUserId,
          channel: TRIP_FIELD_CHANNELS.driverApp,
          companyId: world.companyId,
          locationStamp: input.locationStamp,
          repository: routeRepository,
          tripId: input.tripId,
        })

      const dispatchAttempt = dispatchDriverTrip({
        actorUserId: world.userId,
        companyId: world.companyId,
        dispatch,
        driverId: helperId,
        linkage: reads,
        location: null,
        tripId: world.tripId,
      })
      await expect(dispatchAttempt).rejects.toMatchObject({
        code: 'TRIP_CREW_HELPER_CANNOT_DRIVE',
        status: 403,
      })

      const startAttempt = startFieldTrip({
        actorUserId: world.userId,
        companyId: world.companyId,
        driverId: helperId,
        repository: reads,
        step: FIELD_TRIP_STEP.confirmLoad,
      })
      await expect(startAttempt).rejects.toMatchObject({
        code: 'TRIP_CREW_HELPER_CANNOT_DRIVE',
        status: 403,
      })

      // O motorista da mesma tripulação continua despachando normalmente — regressão.
      const driverDispatch = await dispatchDriverTrip({
        actorUserId: world.userId,
        companyId: world.companyId,
        dispatch,
        driverId: world.driverId,
        linkage: reads,
        location: null,
        tripId: world.tripId,
      })
      expect(driverDispatch).toEqual({ tripStatus: 'dispatched' })
    })
  })

  /**
   * Spec 243 D3: o papel vem da linha de `trip_drivers` de **cada** viagem, na mesma consulta que
   * lista as viagens. A mesma pessoa dirige a primeira e acompanha a segunda.
   */
  testWithPostgres('crewRole é o papel da linha da tripulação de cada viagem', async () => {
    await withDisposableDatabase(async (database) => {
      const world = await seedDispatchedTrip(database)
      const [drivingTrip] = await database.db
        .select({ vehicleId: trips.vehicleId })
        .from(trips)
        .where(eq(trips.id, world.tripId))
      expect(drivingTrip).toBeDefined()
      const otherDriverId = crypto.randomUUID()
      const helpingTripId = crypto.randomUUID()
      await database.db.insert(fleetDrivers).values({
        companyId: world.companyId,
        id: otherDriverId,
        name: 'Outro Motorista',
        taxId: '44444444444',
      })
      await database.db.insert(trips).values({
        companyId: world.companyId,
        id: helpingTripId,
        status: 'dispatched',
        vehicleId: drivingTrip?.vehicleId ?? '',
      })
      await database.db.insert(tripDrivers).values([
        {
          companyId: world.companyId,
          driverId: otherDriverId,
          driverName: 'Outro Motorista',
          driverTaxId: '44444444444',
          position: 1n,
          role: 'driver',
          tripId: helpingTripId,
        },
        {
          companyId: world.companyId,
          driverId: world.driverId,
          driverName: 'Motorista de Campo',
          driverTaxId: '11111111111',
          position: 2n,
          role: 'helper',
          tripId: helpingTripId,
        },
      ])
      const reads = new DrizzleCurrentDriverTripRepository(database.db)

      const opened = await findCurrentDriverTrip({
        companyId: world.companyId,
        membershipId: world.membershipId,
        now: NOW,
        repository: reads,
        scores: new DrizzleDriverScoreRepository(database.db),
      })
      const otherDriverTrips = await reads.listActiveTrips({
        companyId: world.companyId,
        driverId: otherDriverId,
      })

      expect(opened.trips).toHaveLength(2)
      expect(Object.fromEntries(opened.trips.map((trip) => [trip.id, trip.crewRole]))).toEqual({
        [helpingTripId]: 'helper',
        [world.tripId]: 'driver',
      })
      expect(otherDriverTrips.map((trip) => [trip.id, trip.crewRole])).toEqual([
        [helpingTripId, 'driver'],
      ])
    })
  })

  /** Conta com papel de motorista e sem cadastro na frota: problema de configuração, não de viagem. */
  testWithPostgres('conta sem cadastro de motorista se anuncia como tal', async () => {
    await withDisposableDatabase(async (database) => {
      const companyId = crypto.randomUUID()
      const userId = crypto.randomUUID()
      const membershipId = crypto.randomUUID()
      await database.db.insert(companies).values({ id: companyId, status: 'active' })
      await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
      await database.db
        .insert(userCompanyMemberships)
        .values({ companyId, id: membershipId, status: 'active', userId })

      const opened = await findCurrentDriverTrip({
        companyId,
        membershipId,
        now: NOW,
        repository: new DrizzleCurrentDriverTripRepository(database.db),
        scores: new DrizzleDriverScoreRepository(database.db),
      })

      expect(opened).toEqual({
        isRegisteredDriver: false,
        pendingProofs: [],
        registeredPix: null,
        score: null,
        trips: [],
      })
    })
  })
})

/**
 * Spec 217 T308 (RF8, D6) — **a prova de que nada no PWA precisa mudar.** A troca de tripulação
 * (`PATCH /trips/:id/crew`, `DrizzleTripRepository.updateCrew`) já escreve só em `trip_drivers` e
 * `trips.status`; o recorte de `GET /me/trips/current` já é por `trip_drivers.driver_id` + o status
 * da viagem (`listActiveTrips`). Se o efeito aparece aqui, ponta a ponta contra Postgres, sem
 * nenhuma rota nova, a decisão de não escrever código de produção para o app do motorista está
 * provada — não suposta.
 */
describe('a troca de tripulação some/aparece na tela do motorista, sem código novo (spec 217 T308)', () => {
  async function seedCrewSwapFixture(database: TestDatabase['db']): Promise<{
    readonly companyId: string
    readonly firstDriverId: string
    readonly firstMembershipId: string
    readonly firstVehicleId: string
    readonly secondDriverId: string
    readonly secondMembershipId: string
    readonly secondVehicleId: string
    readonly userId: string
  }> {
    const companyId = crypto.randomUUID()
    const userId = crypto.randomUUID()
    const secondUserId = crypto.randomUUID()
    const firstMembershipId = crypto.randomUUID()
    const secondMembershipId = crypto.randomUUID()
    const firstDriverId = crypto.randomUUID()
    const secondDriverId = crypto.randomUUID()
    const firstVehicleId = crypto.randomUUID()
    const secondVehicleId = crypto.randomUUID()

    await database.insert(companies).values({ id: companyId, status: 'active' })
    await database.insert(identityUsers).values([
      { id: userId, status: 'active' },
      { id: secondUserId, status: 'active' },
    ])
    await database.insert(userCompanyMemberships).values([
      { companyId, id: firstMembershipId, status: 'active', userId },
      { companyId, id: secondMembershipId, status: 'active', userId: secondUserId },
    ])
    await database.insert(fleetVehicles).values([
      {
        companyId,
        id: firstVehicleId,
        plate: 'CRW1A11',
        role: 'traction',
        state: 'SP',
        vehicleType: 'tractor_unit',
      },
      {
        companyId,
        id: secondVehicleId,
        plate: 'CRW2B22',
        role: 'traction',
        state: 'SP',
        vehicleType: 'truck',
      },
    ])
    await database.insert(fleetDrivers).values([
      {
        companyId,
        id: firstDriverId,
        membershipId: firstMembershipId,
        name: 'Motorista Um',
        taxId: '33333333333',
      },
      {
        companyId,
        id: secondDriverId,
        membershipId: secondMembershipId,
        name: 'Motorista Dois',
        taxId: '44444444444',
      },
    ])

    return {
      companyId,
      firstDriverId,
      firstMembershipId,
      firstVehicleId,
      secondDriverId,
      secondMembershipId,
      secondVehicleId,
      userId,
    }
  }

  /** O roteiro congela como o congelador de verdade faz — a mesma ressalva de `trip-crew-update.integration.ts`. */
  async function freezeRoutePlannedTrip(
    database: TestDatabase['db'],
    tripId: string,
  ): Promise<void> {
    await database
      .update(trips)
      .set({
        plannedDistanceMeters: 42_000,
        plannedDurationSeconds: 3_600,
        plannedReturnDistanceMeters: 8_000,
        plannedRoute: { criterion: 'cheapest', legs: [], points: [], signature: 'me-trip-308' },
        plannedRouteFrozenAt: new Date(),
        status: 'route_planned',
      })
      .where(eq(trips.id, tripId))
  }

  testWithPostgres(
    'a viagem sai do celular de quem saiu da tripulação e aparece no de quem entrou',
    async () => {
      await withDisposableDatabase(async (database) => {
        const fleet = await seedCrewSwapFixture(database.db)
        const tripRepository = new DrizzleTripRepository(database.db)
        const reads = new DrizzleCurrentDriverTripRepository(database.db)
        const scores = new DrizzleDriverScoreRepository(database.db)

        const created = await tripRepository.create({
          actorUserId: fleet.userId,
          channel: TRIP_FIELD_CHANNELS.backoffice,
          companyId: fleet.companyId,
          crew: [
            {
              driverId: fleet.firstDriverId,
              driverName: 'Motorista Um',
              driverTaxId: '33333333333',
              position: 1,
              role: 'driver',
            },
          ],
          trailerVehicleId: null,
          vehicleId: fleet.firstVehicleId,
        })
        await freezeRoutePlannedTrip(database.db, created.id)

        // Antes da troca: a viagem está no celular do primeiro motorista, e não no do segundo.
        const beforeFirst = await findCurrentDriverTrip({
          companyId: fleet.companyId,
          membershipId: fleet.firstMembershipId,
          now: NOW,
          repository: reads,
          scores,
        })
        expect(beforeFirst.trips.map((trip) => trip.id)).toEqual([created.id])
        const beforeSecond = await findCurrentDriverTrip({
          companyId: fleet.companyId,
          membershipId: fleet.secondMembershipId,
          now: NOW,
          repository: reads,
          scores,
        })
        expect(beforeSecond.trips).toEqual([])

        // A troca só mexe no motorista — o veículo pedido é o mesmo, então o roteiro sobrevive.
        await tripRepository.updateCrew({
          actorUserId: fleet.userId,
          channel: TRIP_FIELD_CHANNELS.backoffice,
          companyId: fleet.companyId,
          crew: [
            {
              driverId: fleet.secondDriverId,
              driverName: 'Motorista Dois',
              driverTaxId: '44444444444',
              position: 1,
              role: 'driver',
            },
          ],
          tripId: created.id,
          vehicleId: fleet.firstVehicleId,
        })
        expect(await readTripStatus(database, created.id)).toBe('route_planned')

        // Depois da troca: some do primeiro, aparece no segundo — mesmo status, nenhuma rota nova.
        const afterFirst = await findCurrentDriverTrip({
          companyId: fleet.companyId,
          membershipId: fleet.firstMembershipId,
          now: NOW,
          repository: reads,
          scores,
        })
        expect(afterFirst.trips).toEqual([])
        const afterSecond = await findCurrentDriverTrip({
          companyId: fleet.companyId,
          membershipId: fleet.secondMembershipId,
          now: NOW,
          repository: reads,
          scores,
        })
        expect(afterSecond.trips.map((trip) => trip.id)).toEqual([created.id])
        expect(afterSecond.trips.map((trip) => trip.status)).toEqual(['route_planned'])
      })
    },
  )

  /**
   * D6: a troca de **veículo** devolve a viagem para `draft` (D3), e `draft` não está em
   * `CURRENT_DRIVER_TRIP_STATUSES` (`drizzle-current-driver-trip.repository.ts:73`) — ninguém deve
   * estar dirigindo para um roteiro que foi invalidado, nem o motorista que continua na tripulação.
   */
  testWithPostgres(
    'trocar o veículo devolve a viagem para draft, e ela some até de quem continua na tripulação',
    async () => {
      await withDisposableDatabase(async (database) => {
        const fleet = await seedCrewSwapFixture(database.db)
        const tripRepository = new DrizzleTripRepository(database.db)
        const reads = new DrizzleCurrentDriverTripRepository(database.db)
        const scores = new DrizzleDriverScoreRepository(database.db)

        const created = await tripRepository.create({
          actorUserId: fleet.userId,
          channel: TRIP_FIELD_CHANNELS.backoffice,
          companyId: fleet.companyId,
          crew: [
            {
              driverId: fleet.firstDriverId,
              driverName: 'Motorista Um',
              driverTaxId: '33333333333',
              position: 1,
              role: 'driver',
            },
          ],
          trailerVehicleId: null,
          vehicleId: fleet.firstVehicleId,
        })
        await freezeRoutePlannedTrip(database.db, created.id)

        const before = await findCurrentDriverTrip({
          companyId: fleet.companyId,
          membershipId: fleet.firstMembershipId,
          now: NOW,
          repository: reads,
          scores,
        })
        expect(before.trips.map((trip) => trip.id)).toEqual([created.id])

        // Mesmo motorista, veículo novo: o roteiro morre (D3) e a viagem regride a `draft`.
        await tripRepository.updateCrew({
          actorUserId: fleet.userId,
          channel: TRIP_FIELD_CHANNELS.backoffice,
          companyId: fleet.companyId,
          crew: [
            {
              driverId: fleet.firstDriverId,
              driverName: 'Motorista Um',
              driverTaxId: '33333333333',
              position: 1,
              role: 'driver',
            },
          ],
          tripId: created.id,
          vehicleId: fleet.secondVehicleId,
        })
        expect(await readTripStatus(database, created.id)).toBe('draft')

        const after = await findCurrentDriverTrip({
          companyId: fleet.companyId,
          membershipId: fleet.firstMembershipId,
          now: NOW,
          repository: reads,
          scores,
        })
        expect(after.trips).toEqual([])
      })
    },
  )
})

/**
 * Spec 217 T604 (D6/D7) — a outra metade do que a T308 já prova. A T308 provou que a viagem
 * **some** de `GET /me/trips/current` quando o motorista sai da tripulação; falta o erro que ele
 * recebe se tentar agir nela mesmo assim. Apurado antes de escrever este teste:
 *
 * - `POST /me/trips/current/dispatch` é a única rota `/me/*` que recebe `tripId` — o recorte é
 *   `isTripOfDriver` (`drizzle-current-driver-trip.repository.ts`), e a recusa é 403
 *   `TRIP_NOT_OF_DRIVER` (`dispatch-driver-trip.use-case.ts`).
 * - As demais rotas `/me/*` recebem `stopId`/`documentId`, e o recorte é por `EXISTS` em
 *   `trip_drivers` dentro de `fieldTripTargetCondition` (`field-trip-target.query.ts`): o alvo
 *   simplesmente "some" da consulta, e o caso de uso lança `TripStopNotReachableError` — 404
 *   `TRIP_STOP_NOT_REACHABLE`. A chegada na parada (`reportStopArrival`) é o caso escolhido aqui.
 *
 * ⚠️ **`DriverNotOnTripError` (422) não é o erro destas rotas** — é do fluxo de "baixa em nome do
 * motorista" pelo escritório (spec 156/ADR-0067, `trip.report-on-behalf`), que resolve o motorista
 * pelo corpo da requisição. Aqui o motorista é resolvido pelo próprio vínculo autenticado, e por
 * isso o erro é outro.
 */
describe('os códigos de erro do motorista removido da tripulação (spec 217 T604)', () => {
  testWithPostgres(
    'motorista removido: 403 no despacho por tripId, 404 na chegada da parada',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedPlannedTrip(database)
        const tripRepository = new DrizzleTripRepository(database.db)
        const reads = new DrizzleCurrentDriverTripRepository(database.db)
        const routeRepository = new DrizzleTripRouteRepository(database.db)
        const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')

        const [tripRow] = await database.db
          .select({ vehicleId: trips.vehicleId })
          .from(trips)
          .where(eq(trips.id, world.tripId))

        // D6: a troca de tripulação — o motorista sai, o veículo continua o mesmo.
        await tripRepository.updateCrew({
          actorUserId: world.userId,
          channel: TRIP_FIELD_CHANNELS.backoffice,
          companyId: world.companyId,
          crew: [],
          tripId: world.tripId,
          vehicleId: tripRow?.vehicleId ?? null,
        })

        // A metade que a T308 já prova: a viagem some da lista dele.
        const opened = await findCurrentDriverTrip({
          companyId: world.companyId,
          membershipId: world.membershipId,
          now: NOW,
          repository: reads,
          scores: new DrizzleDriverScoreRepository(database.db),
        })
        expect(opened.trips).toEqual([])

        // A metade que falta: 403 TRIP_NOT_OF_DRIVER na única rota /me/* que recebe tripId.
        const dispatchAttempt = dispatchDriverTrip({
          actorUserId: world.userId,
          companyId: world.companyId,
          dispatch: (input) =>
            dispatchTrip({
              actorUserId: input.actorUserId,
              channel: TRIP_FIELD_CHANNELS.driverApp,
              companyId: world.companyId,
              locationStamp: input.locationStamp,
              repository: routeRepository,
              tripId: input.tripId,
            }),
          driverId: world.driverId,
          linkage: reads,
          location: null,
          tripId: world.tripId,
        })
        await expect(dispatchAttempt).rejects.toMatchObject({
          code: 'TRIP_NOT_OF_DRIVER',
          status: 403,
        })
        /**
         * A recusa é pelo vínculo (`isTripOfDriver`), antes de qualquer transição — a viagem regride
         * a `awaiting_crew` por causa da D1 (par sem motorista), não por causa da tentativa.
         */
        expect(await readTripStatus(database, world.tripId)).toBe('awaiting_crew')

        // 404 TRIP_STOP_NOT_REACHABLE numa rota de alvo — a chegada na parada.
        const arrivalAttempt = reportStopArrival({
          actorUserId: world.userId,
          companyId: world.companyId,
          driverId: world.driverId,
          idempotencyKey: 'chegada-t604',
          location: null,
          now: NOW,
          stopId: world.stopIds[0] ?? '',
          unitOfWork,
        })
        await expect(arrivalAttempt).rejects.toMatchObject({
          code: 'TRIP_STOP_NOT_REACHABLE',
          status: 404,
        })
      })
    },
  )
})

/**
 * Spec 205: o "Registrar entrega depois" contra Postgres — o fato no evento e no comprovante, a foto
 * obrigatória `late`, a nota com a penalidade que já existe, a linha do tempo, a leitura do
 * comprovante e o replay que não reclassifica. Contrato com dublê passa com a coluna esquecida; este
 * não.
 */
describe('o registro tardio pesa como foto atrasada (spec 205)', () => {
  testWithPostgres(
    'grava o fato, classifica late, pesa na nota e sai na linha do tempo e no comprovante',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        await database.db.insert(companyDeliveryProofSettings).values({
          companyId: world.companyId,
          photo: 'required',
          scoreEffectiveSince: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
        })
        const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
        const proofRepository = new DrizzleDeliveryProofRepository(database.db, 'test-bucket')
        const context = {
          actorUserId: world.userId,
          companyId: world.companyId,
          driverId: world.driverId,
        }
        const [lateDocumentId = '', onTimeDocumentId = '', returnedDocumentId = ''] =
          world.documentIds
        const readEventLateRegistration = async (eventId: string) => {
          const [row] = await database.db
            .select({ lateRegistration: tripStopEvents.lateRegistration })
            .from(tripStopEvents)
            .where(eq(tripStopEvents.id, eventId))
          return row?.lateRegistration
        }
        const attachPhoto = (input: {
          readonly attachmentKey: string
          readonly documentId: string
          readonly lateRegistration?: boolean
        }) =>
          attachDeliveryProof({
            ...context,
            documentId: input.documentId,
            newObjectId: () => crypto.randomUUID(),
            newProofId: () => crypto.randomUUID(),
            now: NOW,
            repository: proofRepository,
            sealDocument: () => Promise.reject(new Error('DOCUMENT_MUST_NOT_BE_SEALED_HERE')),
            storage: { store: async () => ({ sha256: 'e'.repeat(64) }) },
            upload: {
              attachmentKey: input.attachmentKey,
              bytes: new Uint8Array([1, 2, 3]),
              capturedAt: NOW,
              kind: 'photo',
              ...(input.lateRegistration === undefined
                ? {}
                : { lateRegistration: input.lateRegistration }),
              mimeType: 'image/jpeg',
              replaceCanhoto: true, // as fotos seguintes substituem a anterior, confirmado (spec 294 RF26)
              position: { latitude: LOCATION.latitude, longitude: LOCATION.longitude },
              receiverDocument: '',
              receiverName: '',
            },
          })

        for (const [index, stopId] of world.stopIds.entries()) {
          await reportStopArrival({
            confirmOutOfOrder: true, // chega em todas as paradas sem baixar nenhuma
            ...context,
            idempotencyKey: `chegada-tardia-${String(index)}`,
            location: LOCATION,
            now: NOW,
            stopId,
            unitOfWork,
          })
        }

        // 1. A entrega tardia grava o fato; o replay com a mesma chave não o desfaz (D5).
        const late = await reportDocumentDelivery({
          ...context,
          documentId: lateDocumentId,
          idempotencyKey: 'entrega-tardia',
          lateRegistration: true,
          location: LOCATION,
          now: NOW,
          unitOfWork,
        })
        const lateReplay = await reportDocumentDelivery({
          ...context,
          documentId: lateDocumentId,
          idempotencyKey: 'entrega-tardia',
          lateRegistration: false,
          location: LOCATION,
          now: NOW,
          unitOfWork,
        })
        expect(lateReplay.id).toBe(late.id)
        expect(await readEventLateRegistration(late.id)).toBe(true)

        // 2. A entrega na hora fica false, e o replay com o campo não a reclassifica (D5).
        const onTime = await reportDocumentDelivery({
          ...context,
          documentId: onTimeDocumentId,
          idempotencyKey: 'entrega-na-hora',
          location: LOCATION,
          now: NOW,
          unitOfWork,
        })
        await reportDocumentDelivery({
          ...context,
          documentId: onTimeDocumentId,
          idempotencyKey: 'entrega-na-hora',
          lateRegistration: true,
          location: LOCATION,
          now: NOW,
          unitOfWork,
        })
        expect(await readEventLateRegistration(onTime.id)).toBe(false)

        // 3. A devolução tardia é gravada (D3), mas não entra na nota.
        const returned = await reportDocumentReturn({
          ...context,
          documentId: returnedDocumentId,
          idempotencyKey: 'devolucao-tardia',
          lateRegistration: true,
          location: LOCATION,
          now: NOW,
          reason: 'recipient_absent',
          unitOfWork,
        })
        expect(await readEventLateRegistration(returned.id)).toBe(true)

        // 4. Foto no lugar e na hora: a da entrega tardia é late mesmo sem o campo no envio (D2).
        expect(
          (await attachPhoto({ attachmentKey: 'foto-tardia-1', documentId: lateDocumentId }))
            .punctuality,
        ).toBe(PROOF_PUNCTUALITY.late)
        expect(
          (await attachPhoto({ attachmentKey: 'foto-na-hora', documentId: onTimeDocumentId }))
            .punctuality,
        ).toBe(PROOF_PUNCTUALITY.onTime)

        // 5. A substituta com o campo grava o fato; a seguinte sem ele não o lava (D5).
        await attachPhoto({
          attachmentKey: 'foto-tardia-2',
          documentId: lateDocumentId,
          lateRegistration: true,
        })
        await attachPhoto({
          attachmentKey: 'foto-tardia-3',
          documentId: lateDocumentId,
          lateRegistration: false,
        })
        const [lateProof] = await database.db
          .select({
            lateRegistration: tripDeliveryProofs.lateRegistration,
            punctuality: tripDeliveryProofs.punctuality,
          })
          .from(tripDeliveryProofs)
          .where(eq(tripDeliveryProofs.stopEventId, late.id))
        expect(lateProof).toEqual({ lateRegistration: true, punctuality: 'late' })

        // 6. A nota: a entrega tardia pesa latePenaltyPoints (5), como a foto atrasada; o resto não.
        const score = await new DrizzleDriverScoreRepository(database.db).readPenalties({
          companyId: world.companyId,
          driverId: world.driverId,
          now: new Date(NOW.getTime() + 60 * 60 * 1000),
        })
        // Spec 352: os ganhos (1 por entrega do app, padrão) compensam parte da penalidade.
        const gained = score.gains.reduce((sum, gain) => sum + gain.points, 0)
        expect(score.score).toBe(Math.min(100, 95 + gained))
        expect(score.penalties.map((penalty) => [penalty.tripDocumentId, penalty.reason])).toEqual([
          [lateDocumentId, 'late_proof'],
        ])

        // 7. A linha do tempo publica o fato como dado.
        const timeline = await listTripTimeline(database.db, {
          companyId: world.companyId,
          cursor: null,
          limit: 100,
          tripId: world.tripId,
        })
        const lateRegistrationById = new Map(
          timeline.items.map((item) => [item.id, item.lateRegistration]),
        )
        expect(lateRegistrationById.get(late.id)).toBe(true)
        expect(lateRegistrationById.get(onTime.id)).toBe(false)
        expect(lateRegistrationById.get(returned.id)).toBe(true)
        expect(
          timeline.items
            .filter((item) => item.kind === 'stop.arrived')
            .every((item) => item.lateRegistration === false),
        ).toBe(true)

        // 8. A leitura do comprovante no painel também.
        const lateProofs = await listDeliveryProofs(database.db, {
          companyId: world.companyId,
          documentId: lateDocumentId,
          tripId: world.tripId,
        })
        const onTimeProofs = await listDeliveryProofs(database.db, {
          companyId: world.companyId,
          documentId: onTimeDocumentId,
          tripId: world.tripId,
        })
        expect(lateProofs.map((proof) => proof.lateRegistration)).toEqual([true])
        expect(onTimeProofs.map((proof) => proof.lateRegistration)).toEqual([false])
      })
    },
  )

  /**
   * Spec 205 (revisão da 206): o "Registrar entrega depois" existe justamente para quem não tocou
   * "Cheguei". A última baixa da parada sem chegada fechava a parada sem `arrived_at` e violava
   * `trip_stops_completed_requires_arrived_check` — 500, e a fila da app reenviava para sempre.
   */
  testWithPostgres(
    'a última baixa da parada sem chegada fecha a parada com a chegada preenchida',
    async () => {
      await withDisposableDatabase(async (database) => {
        const world = await seedDispatchedTrip(database)
        const unitOfWork = new DrizzleDriverFieldReportUnitOfWork(database.db, 'test-bucket')
        const context = {
          actorUserId: world.userId,
          companyId: world.companyId,
          driverId: world.driverId,
        }
        const [firstDocumentId = '', secondDocumentId = '', lastDocumentId = ''] = world.documentIds

        // Parada 1, sem "Cheguei": entrega tardia e, por último, devolução tardia.
        await reportDocumentDelivery({
          ...context,
          documentId: firstDocumentId,
          idempotencyKey: 'sem-chegada-entrega',
          lateRegistration: true,
          location: null,
          now: NOW,
          unitOfWork,
        })
        const returned = await reportDocumentReturn({
          ...context,
          documentId: secondDocumentId,
          idempotencyKey: 'sem-chegada-devolucao',
          lateRegistration: true,
          location: null,
          now: NOW,
          reason: 'recipient_absent',
          unitOfWork,
        })
        expect(returned.stopCompleted).toBe(true)

        // Parada 2, sem "Cheguei" e sem o campo: a última entrega da viagem.
        const last = await reportDocumentDelivery({
          ...context,
          documentId: lastDocumentId,
          idempotencyKey: 'sem-chegada-sem-campo',
          location: null,
          now: NOW,
          unitOfWork,
        })
        expect(last.stopCompleted).toBe(true)
        expect(last.tripCompleted).toBe(true)

        const stops = await database.db
          .select({ arrivedAt: tripStops.arrivedAt, completedAt: tripStops.completedAt })
          .from(tripStops)
          .where(eq(tripStops.tripId, world.tripId))
        expect(stops).toHaveLength(2)
        for (const stop of stops) {
          expect(stop.arrivedAt).toEqual(NOW)
          expect(stop.completedAt).toEqual(NOW)
        }
      })
    },
  )
})

async function readTripStatus(database: TestDatabase, tripId: string): Promise<string> {
  const [trip] = await database.db.select().from(trips).where(eq(trips.id, tripId))

  return trip?.status ?? 'unknown'
}

async function seedDriverOnly(database: TestDatabase): Promise<{
  readonly companyId: string
  readonly driverId: string
  readonly membershipId: string
  readonly userId: string
}> {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  const driverId = crypto.randomUUID()

  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: membershipId, status: 'active', userId })
  await database.db.insert(fleetDrivers).values({
    companyId,
    id: driverId,
    membershipId,
    name: 'Motorista de Outra Empresa',
    taxId: '22222222222',
  })

  return { companyId, driverId, membershipId, userId }
}

async function countDispatchSnapshots(database: TestDatabase, companyId: string): Promise<number> {
  const rows = await database.db
    .select({ id: tripDispatchSnapshots.id })
    .from(tripDispatchSnapshots)
    .where(eq(tripDispatchSnapshots.companyId, companyId))

  return rows.length
}

/** A viagem antes da porta: roteiro planejado (ou o status pedido), notas já carregadas. */
async function seedPlannedTrip(
  database: TestDatabase,
  options: { readonly status?: 'draft' | 'route_planned' } = {},
): Promise<World> {
  return seedDispatchedTrip(database, { status: options.status ?? 'route_planned' })
}

/** Viagem já despachada, com duas paradas e três notas carregadas — o estado em que a rua começa. */
async function seedDispatchedTrip(
  database: TestDatabase,
  options: { readonly status?: 'draft' | 'dispatched' | 'route_planned' } = {},
): Promise<World> {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  const driverId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()
  const trailerId = crypto.randomUUID()
  const tripId = crypto.randomUUID()
  const stopIds = [crypto.randomUUID(), crypto.randomUUID()]

  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: membershipId, status: 'active', userId })
  await database.db.insert(fleetVehicles).values([
    {
      companyId,
      id: vehicleId,
      plate: 'GCQ8E47',
      role: 'traction',
      state: 'SP',
      vehicleType: 'tractor_unit',
    },
    { companyId, id: trailerId, plate: 'RTE6K89', role: 'trailer', state: 'SP', vehicleType: '' },
  ])
  await database.db.insert(fleetDrivers).values({
    companyId,
    id: driverId,
    membershipId,
    name: 'Motorista de Campo',
    taxId: '11111111111',
  })
  // Feature 147 D3/Q1b: o cavalo não sai sem carreta atrelada.
  await database.db.insert(trips).values({
    companyId,
    id: tripId,
    status: options.status ?? 'dispatched',
    trailerVehicleId: trailerId,
    vehicleId,
  })
  await database.db.insert(tripDrivers).values({
    companyId,
    driverId,
    driverName: 'Motorista de Campo',
    driverTaxId: '11111111111',
    position: 1n,
    tripId,
  })
  await database.db.insert(tripStops).values([
    {
      addressKey: '3550308|01001000|100',
      companyId,
      id: stopIds[0] ?? '',
      label: 'Centro, 100',
      sequence: 1n,
      tripId,
    },
    {
      addressKey: '3550308|04538133|200',
      companyId,
      id: stopIds[1] ?? '',
      label: 'Faria Lima, 200',
      sequence: 2n,
      tripId,
    },
  ])

  const documentIds: string[] = []
  const nfeDocumentIds: string[] = []
  for (const [index, stopId] of [stopIds[0], stopIds[0], stopIds[1]].entries()) {
    const nfeDocumentId = await seedNfeDocument(database, {
      companyId,
      suffix: String(index + 1),
      userId,
    })
    const tripDocumentId = crypto.randomUUID()
    await database.db.insert(tripDocuments).values({
      companyId,
      id: tripDocumentId,
      loadedAt: new Date('2026-08-26T08:00:00.000Z'),
      nfeDocumentId,
      separatedAt: new Date('2026-08-26T07:00:00.000Z'),
      separationStatus: 'loaded',
      stopId: stopId ?? '',
      tripId,
    })
    documentIds.push(tripDocumentId)
    nfeDocumentIds.push(nfeDocumentId)
  }

  return { companyId, documentIds, driverId, membershipId, nfeDocumentIds, stopIds, tripId, userId }
}

async function seedNfeDocument(
  database: TestDatabase,
  input: { readonly companyId: string; readonly suffix: string; readonly userId: string },
): Promise<string> {
  const importId = crypto.randomUUID()
  const documentId = crypto.randomUUID()
  const xmlObjectId = crypto.randomUUID()
  const sha = input.suffix.repeat(64)

  await database.db.insert(storedObjects).values({
    bucket: 'integration',
    companyId: input.companyId,
    id: xmlObjectId,
    mimeType: 'application/xml',
    objectKey: `nfe/me-trip-${input.suffix}.xml`,
    provider: 's3',
    purpose: 'nfe_document',
    sha256: sha,
    sizeBytes: 100n,
    status: 'final',
  })
  await database.db.insert(nfeImports).values({
    companyId: input.companyId,
    correlationId: `correlation-me-trip-${input.suffix}`,
    id: importId,
    idempotencyKey: `me-trip-${input.suffix}`,
    requestFingerprint: `fingerprint-me-trip-${input.suffix}`,
    requestedByUserId: input.userId,
    source: 'upload',
    status: 'completed',
  })
  await database.db.insert(nfeDocuments).values({
    accessKey: `${input.suffix}${'1'.repeat(43)}`,
    authorizationProtocol: `protocol-me-trip-${input.suffix}`,
    companyId: input.companyId,
    createdByUserId: input.userId,
    freightValue: '0.0000',
    id: documentId,
    importId,
    issuedAt: new Date('2026-08-26T06:00:00.000Z'),
    model: '55',
    number: input.suffix,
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

  const participantId = crypto.randomUUID()
  await database.db.insert(nfeParticipants).values({
    companyId: input.companyId,
    documentId,
    id: participantId,
    legalName: `Destinatario ${input.suffix}`,
    role: 'recipient',
    // Spec 193 D14: CNPJ (14 dígitos) — o destinatário deste fixture é sempre PJ.
    taxId: '11222333000181',
  })
  await database.db.insert(nfeAddresses).values({
    city: 'Sao Paulo',
    cityCode: '3550308',
    companyId: input.companyId,
    number: '100',
    participantId,
    postalCode: '01001000',
    state: 'SP',
    street: 'Rua da Rua',
  })

  return documentId
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_057',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) => createDrizzleProvider({ connection: connectionString }),
    operation,
  })
}

/**
 * Spec 270: um tipo geral e um tipo `listed` só da contratante da primeira nota (emitente cadastrado);
 * a segunda nota fica sem contratante.
 */
async function seedScopedTypes(
  database: TestDatabase,
  world: World,
): Promise<{
  readonly contractorId: string
  readonly generalTypeId: string
  readonly listedTypeId: string
}> {
  const generalTypeId = crypto.randomUUID()
  const listedTypeId = crypto.randomUUID()
  await database.db.insert(companyOccurrenceTypes).values([
    {
      active: true,
      attachmentMode: 'optional',
      companyId: world.companyId,
      flow: 'document',
      id: generalTypeId,
      name: 'Avaria geral',
      notifies: false,
      redeliveryPolicy: 'allowed',
      stage: 'delivery',
    },
    {
      active: true,
      attachmentMode: 'optional',
      companyId: world.companyId,
      contractorScope: 'listed',
      flow: 'document',
      id: listedTypeId,
      name: 'Procedimento da contratante',
      notifies: false,
      redeliveryPolicy: 'allowed',
      stage: 'delivery',
    },
  ])
  const emitterTaxId = '22333444000155'
  const contractorId = crypto.randomUUID()
  await database.db.insert(nfeParticipants).values({
    companyId: world.companyId,
    documentId: world.nfeDocumentIds[0] ?? '',
    id: crypto.randomUUID(),
    legalName: 'Distribuidora Alfa',
    role: 'emitter',
    taxId: emitterTaxId,
  })
  await database.db
    .insert(contractors)
    .values({ companyId: world.companyId, id: contractorId, taxId: emitterTaxId })
  await database.db
    .insert(companyOccurrenceTypeContractors)
    .values({ companyId: world.companyId, contractorId, occurrenceTypeId: listedTypeId })
  return { contractorId, generalTypeId, listedTypeId }
}

async function captureError(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run()
    return undefined
  } catch (error) {
    return error
  }
}
