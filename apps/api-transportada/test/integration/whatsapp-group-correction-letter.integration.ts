/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { eq } from 'drizzle-orm'

import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service'
import {
  companies,
  fleetDrivers,
  fleetVehicles,
  identityUsers,
  nfeDocuments,
  nfeEvents,
  nfeImports,
  storedObjects,
  tripDocuments,
  tripDrivers,
  trips,
  userCompanyMemberships,
} from '../../src/database/database.schema'
import { createReadCorrectionLetterUseCase } from '../../src/nfe-correction-letters/application/read-correction-letter.use-case'
import {
  createDrizzleCorrectionLetterSource,
  loadCorrectionLetterBadgesByAccessKey,
} from '../../src/nfe-correction-letters/infrastructure/drizzle-nfe-correction-letter.query'
import { findDriverReachableDocument } from '../../src/trips/infrastructure/delivery-proof-read.support'
import { createGroupCorrectionLetterPorts } from '../../src/whatsapp/infrastructure/whatsapp-group-correction-letter.adapter'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const SHA = 'b'.repeat(64)
const CORRECTION_LETTER = '110110'

describe('whatsapp group correction letter adapter integration', () => {
  testWithPostgres(
    'lists only the live notes of the driver trip that have a letter, and reads files only for them',
    async () => {
      await withDisposableDatabase(async (database) => {
        const seeded = await seed(database)
        const ports = buildPorts(database)

        const listed = await ports.listDocuments({
          companyId: seeded.companyId,
          driverId: seeded.driverA,
        })
        expect(listed.map((note) => note.documentNumber)).toEqual(['1'])
        expect(listed[0]?.sequence).toBe(2)
        expect(listed[0]?.documentId).toBe(seeded.tripDocumentWithLetters)

        const other = await ports.listDocuments({
          companyId: seeded.companyId,
          driverId: seeded.driverB,
        })
        expect(other.map((note) => note.documentNumber)).toEqual(['4'])

        const own = await ports.readFiles({
          companyId: seeded.companyId,
          documentId: seeded.tripDocumentWithLetters,
          driverId: seeded.driverA,
        })
        expect(own?.pdf.fileName).toContain('-2.pdf')
        expect(own?.xml.fileName).toContain('-2.xml')

        for (const documentId of [
          seeded.tripDocumentWithLetters,
          seeded.tripDocumentReleased,
          seeded.tripDocumentWithoutLetter,
        ]) {
          expect(
            await ports.readFiles({
              companyId: seeded.companyId,
              documentId,
              driverId:
                documentId === seeded.tripDocumentWithLetters ? seeded.driverB : seeded.driverA,
            }),
          ).toBeNull()
        }
      })
    },
    60_000,
  )

  testWithPostgres(
    'a rejected letter does not count: the highest accepted sequence wins everywhere',
    async () => {
      await withDisposableDatabase(async (database) => {
        const seeded = await seed(database)
        await seedEvent(database, {
          accessKey: seeded.accessKeyWithLetters,
          companyId: seeded.companyId,
          sequence: 3,
          statusCode: '573',
        })
        const source = createDrizzleCorrectionLetterSource(database.db)

        const current = await source.findCurrentForNfeDocument({
          companyId: seeded.companyId,
          documentId: seeded.documentWithLetters,
        })
        const badges = await loadCorrectionLetterBadgesByAccessKey(database.db, {
          accessKeys: [seeded.accessKeyWithLetters],
          companyId: seeded.companyId,
        })

        expect(current?.summary.sequence).toBe(2)
        expect(badges.get(seeded.accessKeyWithLetters)?.sequence).toBe(2)
      })
    },
    60_000,
  )

  testWithPostgres(
    'another company cannot read the letter of a note by its trip document id',
    async () => {
      await withDisposableDatabase(async (database) => {
        const seeded = await seed(database)
        const source = createDrizzleCorrectionLetterSource(database.db)

        expect(
          await source.findCurrentForTripDocument({
            companyId: crypto.randomUUID(),
            documentId: seeded.tripDocumentWithLetters,
          }),
        ).toBeNull()
        expect(
          await source.findCurrentForTripDocument({
            companyId: seeded.companyId,
            documentId: seeded.tripDocumentWithLetters,
          }),
        ).not.toBeNull()
      })
    },
    60_000,
  )
})

function buildPorts(database: TestDatabase) {
  const logger = { debug() {}, error() {}, info() {}, warn() {} } as never
  return createGroupCorrectionLetterPorts({
    database: database.db,
    findCurrentTripId: async ({ driverId }) => {
      const [row] = await database.db
        .select({ tripId: tripDrivers.tripId })
        .from(tripDrivers)
        .where(eq(tripDrivers.driverId, driverId))
        .limit(1)
      return row?.tripId ?? null
    },
    loadBadges: (input) => loadCorrectionLetterBadgesByAccessKey(database.db, input),
    logger,
    readLetter: createReadCorrectionLetterUseCase({
      reachable: {
        findReachableDocument: (query) => findDriverReachableDocument(database.db, query),
      },
      renderer: { render: async () => ({ bytes: new Uint8Array([1, 2, 3]) }) },
      source: createDrizzleCorrectionLetterSource(database.db),
      xmlReader: { readXml: async () => new TextEncoder().encode('<xml/>') },
    }),
    sendDocument: async () => undefined,
  })
}

async function seed(database: TestDatabase) {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()
  const tripA = crypto.randomUUID()
  const tripB = crypto.randomUUID()
  const driverA = crypto.randomUUID()
  const driverB = crypto.randomUUID()

  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: crypto.randomUUID(), status: 'active', userId })
  const documentXmlObjectId = await seedStoredObject(database, companyId, `nfe/${companyId}.xml`)
  await database.db.insert(nfeImports).values({
    companyId,
    correlationId: `correlation-${companyId}`,
    id: importId,
    idempotencyKey: `import-${companyId}`,
    requestFingerprint: `fingerprint-${companyId}`,
    requestedByUserId: userId,
    source: 'upload',
    status: 'completed',
  })
  await database.db.insert(fleetVehicles).values({
    companyId,
    id: vehicleId,
    plate: 'GCQ8E47',
    role: 'traction',
    state: 'SP',
    vehicleType: 'tractor_unit',
  })
  for (const tripId of [tripA, tripB]) {
    await database.db.insert(trips).values({
      companyId,
      id: tripId,
      status: 'in_transit',
      vehicleId: tripId === tripA ? vehicleId : null,
    })
  }
  for (const [driverId, taxId, tripId] of [
    [driverA, '11111111111', tripA],
    [driverB, '22222222222', tripB],
  ] as const) {
    await database.db.insert(fleetDrivers).values({ companyId, id: driverId, name: taxId, taxId })
    await database.db.insert(tripDrivers).values({
      companyId,
      driverId,
      driverName: taxId,
      driverTaxId: taxId,
      position: 1n,
      tripId,
    })
  }

  const withLetters = await seedDocument(database, {
    companyId,
    importId,
    number: '1',
    userId,
    xmlObjectId: documentXmlObjectId,
  })
  const withoutLetter = await seedDocument(database, {
    companyId,
    importId,
    number: '2',
    userId,
    xmlObjectId: documentXmlObjectId,
  })
  const released = await seedDocument(database, {
    companyId,
    importId,
    number: '3',
    userId,
    xmlObjectId: documentXmlObjectId,
  })
  const otherTrip = await seedDocument(database, {
    companyId,
    importId,
    number: '4',
    userId,
    xmlObjectId: documentXmlObjectId,
  })

  const tripDocumentWithLetters = await seedTripDocument(database, {
    companyId,
    nfeDocumentId: withLetters.documentId,
    tripId: tripA,
  })
  const tripDocumentWithoutLetter = await seedTripDocument(database, {
    companyId,
    nfeDocumentId: withoutLetter.documentId,
    tripId: tripA,
  })
  const tripDocumentReleased = await seedTripDocument(database, {
    companyId,
    nfeDocumentId: released.documentId,
    releasedAt: new Date(),
    tripId: tripA,
  })
  await seedTripDocument(database, {
    companyId,
    nfeDocumentId: otherTrip.documentId,
    tripId: tripB,
  })

  for (const accessKey of [withLetters.accessKey, released.accessKey, otherTrip.accessKey]) {
    for (const sequence of accessKey === withLetters.accessKey ? [1, 2] : [1]) {
      await seedEvent(database, { accessKey, companyId, sequence })
    }
  }

  return {
    accessKeyWithLetters: withLetters.accessKey,
    companyId,
    documentWithLetters: withLetters.documentId,
    driverA,
    driverB,
    tripDocumentReleased,
    tripDocumentWithLetters,
    tripDocumentWithoutLetter,
  }
}

async function seedStoredObject(
  database: TestDatabase,
  companyId: string,
  key: string,
): Promise<string> {
  const id = crypto.randomUUID()
  await database.db.insert(storedObjects).values({
    bucket: 'integration',
    companyId,
    id,
    mimeType: 'application/xml',
    objectKey: key,
    provider: 's3',
    purpose: 'nfe_document',
    sha256: SHA,
    sizeBytes: 100n,
    status: 'final',
  })
  return id
}

async function seedDocument(
  database: TestDatabase,
  input: {
    readonly companyId: string
    readonly importId: string
    readonly number: string
    readonly userId: string
    readonly xmlObjectId: string
  },
): Promise<{ readonly accessKey: string; readonly documentId: string }> {
  const documentId = crypto.randomUUID()
  const accessKey = `3526081234567800019955001${input.number.padStart(9, '0')}1000000018`
  await database.db.insert(nfeDocuments).values({
    accessKey,
    authorizationProtocol: `protocol-${documentId}`,
    companyId: input.companyId,
    createdByUserId: input.userId,
    freightValue: '0.0000',
    id: documentId,
    importId: input.importId,
    issuedAt: new Date('2026-08-13T12:00:00.000Z'),
    model: '55',
    number: input.number,
    operationNature: 'Venda',
    operationType: '1',
    productsValue: '1000.0000',
    series: '1',
    source: 'upload',
    status: 'authorized',
    totalValue: '1000.0000',
    xmlObjectId: input.xmlObjectId,
    xmlSha256: SHA,
  })
  return { accessKey, documentId }
}

async function seedTripDocument(
  database: TestDatabase,
  input: {
    readonly companyId: string
    readonly nfeDocumentId: string
    readonly releasedAt?: Date
    readonly tripId: string
  },
): Promise<string> {
  const id = crypto.randomUUID()
  await database.db.insert(tripDocuments).values({
    companyId: input.companyId,
    id,
    nfeDocumentId: input.nfeDocumentId,
    ...(input.releasedAt === undefined ? {} : { releasedAt: input.releasedAt }),
    separationStatus: 'loaded',
    tripId: input.tripId,
  })
  return id
}

async function seedEvent(
  database: TestDatabase,
  input: {
    readonly accessKey: string
    readonly companyId: string
    readonly sequence: number
    readonly statusCode?: string
  },
): Promise<void> {
  await database.db.insert(nfeEvents).values({
    companyId: input.companyId,
    correctionText: `correcao ${input.sequence}`,
    eventSequence: BigInt(input.sequence),
    eventType: CORRECTION_LETTER,
    occurredAt: new Date(`2026-12-0${input.sequence}T13:30:00.000Z`),
    protocol: `13500000000000${input.sequence}`,
    statusCode: input.statusCode ?? '135',
    targetAccessKey: input.accessKey,
    xmlObjectId: await seedStoredObject(
      database,
      input.companyId,
      `cce/${input.companyId}/${input.accessKey}-${input.sequence}.xml`,
    ),
  })
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_t350b',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) => createDrizzleProvider({ connection: connectionString }),
    operation,
  })
}
