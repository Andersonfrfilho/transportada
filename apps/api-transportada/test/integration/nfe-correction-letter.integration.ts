/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import { withDisposableDatabase as withDisposableDatabaseLifecycle } from '../fixtures/disposable-database.fixture.js'
import { runDatabaseMigrations } from '../../src/database/database-migration.service'
import {
  companies,
  fleetVehicles,
  identityUsers,
  nfeDocuments,
  nfeEvents,
  nfeImports,
  storedObjects,
  tripDocuments,
  userCompanyMemberships,
  trips,
} from '../../src/database/database.schema'
import {
  createDrizzleCorrectionLetterSource,
  loadCorrectionLetterBadgesByAccessKey,
  loadCorrectionLetterBadgesByDocumentId,
} from '../../src/nfe-correction-letters/infrastructure/drizzle-nfe-correction-letter.query'
import { DrizzleNfeDocumentRepository } from '../../src/nfe-documents/infrastructure/drizzle-nfe-document.repository'
import type { NfeStorageGateway } from '../../src/storage/infrastructure/nfe-storage-gateway'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const SHA = 'a'.repeat(64)
const NOT_STORAGE = {} as NfeStorageGateway
const CORRECTION_LETTER = '110110'

describe('nfe correction letter integration', () => {
  /** CA03: com duas cartas, tudo entrega a de maior sequência (D1). */
  testWithPostgres(
    'the letter with the highest sequence wins, in the lookup, the badge and the listing',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database)
        const source = createDrizzleCorrectionLetterSource(database.db)

        const current = await source.findCurrentForNfeDocument({
          companyId: company.companyId,
          documentId: company.documentWithLetters,
        })

        expect(current?.summary.sequence).toBe(2)
        expect(current?.summary.correctionText).toBe('segunda correcao')
        expect(current?.summary.protocol).toBe('135000000000002')
        expect(current?.objectKey).toBe(`cce/${company.companyId}/2.xml`)
        expect(current?.accessKey).toBe(company.accessKeyWithLetters)

        const byDocument = await loadCorrectionLetterBadgesByDocumentId(database.db, {
          companyId: company.companyId,
          documentIds: [company.documentWithLetters, company.documentWithoutLetter],
        })
        expect([...byDocument.keys()]).toEqual([company.documentWithLetters])
        expect(byDocument.get(company.documentWithLetters)?.sequence).toBe(2)

        const byAccessKey = await loadCorrectionLetterBadgesByAccessKey(database.db, {
          accessKeys: [company.accessKeyWithLetters, company.accessKeyWithoutLetter],
          companyId: company.companyId,
        })
        expect(byAccessKey.get(company.accessKeyWithLetters)).toEqual(
          byDocument.get(company.documentWithLetters),
        )
        expect(byAccessKey.has(company.accessKeyWithoutLetter)).toBe(false)

        const repository = new DrizzleNfeDocumentRepository(database.db, NOT_STORAGE)
        const page = await repository.list({
          accessKey: null,
          context: {
            companyId: company.companyId,
            kind: 'company',
            membershipId: crypto.randomUUID(),
            permissions: new Set<never>(),
            roles: [],
            userId: company.userId,
          },
          cursor: null,
          limit: 50,
        })
        const listed = new Map(page.items.map((item) => [item.id, item.correctionLetter]))
        expect(listed.get(company.documentWithLetters)?.sequence).toBe(2)
        expect(listed.get(company.documentWithoutLetter)).toBeNull()
      })
    },
    60_000,
  )

  testWithPostgres(
    'a failing badge query does not take the listing down: the page comes back with no letter',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database)
        const failing = new Proxy(database.db, {
          get(target, property, receiver) {
            if (property !== 'selectDistinctOn') return Reflect.get(target, property, receiver)
            return (columns: unknown, fields: Record<string, unknown>) => {
              if ('sequence' in fields) throw new Error('badge query down')
              return (target.selectDistinctOn as (...args: unknown[]) => unknown).call(
                target,
                columns,
                fields,
              )
            }
          },
        })
        const warnings: unknown[] = []
        const logger = {
          debug() {},
          error() {},
          info() {},
          warn: (_message: string, metadata: unknown) => warnings.push(metadata),
        }
        const repository = new DrizzleNfeDocumentRepository(
          failing as typeof database.db,
          NOT_STORAGE,
          logger as never,
        )

        const page = await repository.list({
          accessKey: null,
          context: {
            companyId: company.companyId,
            kind: 'company',
            membershipId: crypto.randomUUID(),
            permissions: new Set<never>(),
            roles: [],
            userId: company.userId,
          },
          cursor: null,
          limit: 50,
        })

        expect(page.items.length).toBe(2)
        expect(page.items.every((item) => item.correctionLetter === null)).toBe(true)
        expect(warnings).toEqual([
          { companyId: company.companyId, documentCount: 2, errorName: 'Error' },
        ])
      })
    },
    60_000,
  )

  testWithPostgres(
    'a note without a letter, another company and an unlinked trip note find nothing',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database)
        const other = await seedCompany(database)
        const source = createDrizzleCorrectionLetterSource(database.db)

        expect(
          await source.findCurrentForNfeDocument({
            companyId: company.companyId,
            documentId: company.documentWithoutLetter,
          }),
        ).toBeNull()
        expect(
          await source.findCurrentForNfeDocument({
            companyId: other.companyId,
            documentId: company.documentWithLetters,
          }),
        ).toBeNull()
        expect(
          await source.findCurrentForTripDocument({
            companyId: company.companyId,
            documentId: crypto.randomUUID(),
          }),
        ).toBeNull()
        expect(
          (
            await loadCorrectionLetterBadgesByDocumentId(database.db, {
              companyId: other.companyId,
              documentIds: [company.documentWithLetters],
            })
          ).size,
        ).toBe(0)
      })
    },
    60_000,
  )

  testWithPostgres(
    'the driver lookup goes from the trip document to the current letter of its NF-e',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database)
        const source = createDrizzleCorrectionLetterSource(database.db)

        const found = await source.findCurrentForTripDocument({
          companyId: company.companyId,
          documentId: company.tripDocumentWithLetters,
        })
        const withoutLetter = await source.findCurrentForTripDocument({
          companyId: company.companyId,
          documentId: company.tripDocumentWithoutLetter,
        })

        expect(found?.summary.sequence).toBe(2)
        expect(withoutLetter).toBeNull()
      })
    },
    60_000,
  )
})

type SeededCompany = {
  readonly accessKeyWithLetters: string
  readonly accessKeyWithoutLetter: string
  readonly companyId: string
  readonly documentWithLetters: string
  readonly documentWithoutLetter: string
  readonly tripDocumentWithLetters: string
  readonly tripDocumentWithoutLetter: string
  readonly userId: string
}

async function seedCompany(database: TestDatabase): Promise<SeededCompany> {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()
  const tripId = crypto.randomUUID()

  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db.insert(companies).values({ id: companyId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId, id: crypto.randomUUID(), status: 'active', userId })
  const documentXmlObjectId = await seedStoredObject(database, {
    companyId,
    key: `nfe/${companyId}.xml`,
  })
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
  await database.db.insert(trips).values({ companyId, id: tripId, status: 'in_transit', vehicleId })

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
  const tripDocumentWithLetters = await seedTripDocument(database, {
    companyId,
    nfeDocumentId: withLetters.documentId,
    tripId,
  })
  const tripDocumentWithoutLetter = await seedTripDocument(database, {
    companyId,
    nfeDocumentId: withoutLetter.documentId,
    tripId,
  })
  for (const sequence of [1, 2]) {
    await seedEvent(database, {
      accessKey: withLetters.accessKey,
      companyId,
      sequence,
      xmlObjectId: await seedStoredObject(database, {
        companyId,
        key: `cce/${companyId}/${sequence}.xml`,
      }),
    })
  }
  // Outro tipo de evento (cancelamento) com sequência maior não pode virar "carta".
  await seedEvent(database, {
    accessKey: withoutLetter.accessKey,
    companyId,
    eventType: '110111',
    sequence: 9,
    xmlObjectId: await seedStoredObject(database, { companyId, key: `cancel/${companyId}.xml` }),
  })

  return {
    accessKeyWithLetters: withLetters.accessKey,
    accessKeyWithoutLetter: withoutLetter.accessKey,
    companyId,
    documentWithLetters: withLetters.documentId,
    documentWithoutLetter: withoutLetter.documentId,
    tripDocumentWithLetters,
    tripDocumentWithoutLetter,
    userId,
  }
}

async function seedStoredObject(
  database: TestDatabase,
  input: { readonly companyId: string; readonly key: string },
): Promise<string> {
  const id = crypto.randomUUID()
  await database.db.insert(storedObjects).values({
    bucket: 'integration',
    companyId: input.companyId,
    id,
    mimeType: 'application/xml',
    objectKey: input.key,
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
  input: { readonly companyId: string; readonly nfeDocumentId: string; readonly tripId: string },
): Promise<string> {
  const id = crypto.randomUUID()
  await database.db.insert(tripDocuments).values({
    companyId: input.companyId,
    id,
    nfeDocumentId: input.nfeDocumentId,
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
    readonly eventType?: string
    readonly sequence: number
    readonly xmlObjectId: string
  },
): Promise<void> {
  const isLetter = (input.eventType ?? CORRECTION_LETTER) === CORRECTION_LETTER
  await database.db.insert(nfeEvents).values({
    companyId: input.companyId,
    correctionText: isLetter
      ? input.sequence === 2
        ? 'segunda correcao'
        : 'primeira correcao'
      : null,
    eventSequence: BigInt(input.sequence),
    eventType: input.eventType ?? CORRECTION_LETTER,
    occurredAt: new Date(`2026-12-0${input.sequence}T13:30:00.000Z`),
    protocol: `13500000000000${input.sequence}`,
    statusCode: '135',
    targetAccessKey: input.accessKey,
    xmlObjectId: input.xmlObjectId,
  })
}

async function withDisposableDatabase(
  operation: (database: TestDatabase) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('A PostgreSQL test URL is required')
  await withDisposableDatabaseLifecycle({
    adminUrl: databaseUrl,
    namePrefix: 'transportada_t350',
    migrate: (connectionString) => runDatabaseMigrations({ connectionString }),
    open: (connectionString) => createDrizzleProvider({ connection: connectionString }),
    operation,
  })
}
