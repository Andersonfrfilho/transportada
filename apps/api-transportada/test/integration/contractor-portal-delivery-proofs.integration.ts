/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Comprovantes de entrega no portal contra Postgres: a lista sai pela chave de acesso no recorte do
 * contratante, o canhoto recusado não sai, a nota do vizinho responde como inexistente, e o PDF do
 * período junta só os comprovantes das notas dele.
 */
import { SQL } from 'bun'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import { createExportContractorProofPdfUseCase } from '../../src/contractor-portal/application/export-contractor-proof-pdf.use-case.js'
import {
  createReadContractorDeliveryProofImageUseCase,
  createReadContractorDeliveryProofsUseCase,
} from '../../src/contractor-portal/application/read-contractor-delivery-proofs.use-case.js'
import { resolveContractorDeliveryPeriod } from '../../src/contractor-portal/domain/contractor-delivery-period.policy.js'
import {
  ContractorDeliveryNotFoundError,
  ContractorDeliveryProofsEmptyError,
} from '../../src/contractor-portal/domain/contractor-portal.error.js'
import { DrizzleContractorDeliveryProofRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-delivery-proof.repository.js'
import { DrizzleContractorPortalRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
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
import {
  tripDeliveryProofs,
  tripDocuments,
  tripStopEvents,
  tripStops,
  trips,
} from '../../src/database/trip.schema.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import type { TripProofPdfBlock } from '../../src/trips/domain/trip-proof-report.types.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

type TestDatabase = ReturnType<typeof createDrizzleProvider>

const NOW = new Date('2026-12-02T12:00:00.000Z')
const OWN_TAX_ID = '30290856000160'
const OTHER_TAX_ID = '12345678000190'

type ProofSeed = {
  readonly kind: 'cargo' | 'photo' | 'signature'
  readonly mimeType: string
  readonly review: 'approved' | 'not_applicable' | 'rejected'
}

type NoteSeed = {
  readonly key: string
  readonly proofs: readonly ProofSeed[]
  readonly tax: string
}

const NOTES: readonly NoteSeed[] = [
  {
    key: 'own',
    proofs: [
      { kind: 'photo', mimeType: 'image/jpeg', review: 'approved' },
      { kind: 'signature', mimeType: 'image/png', review: 'not_applicable' },
      { kind: 'photo', mimeType: 'image/jpeg', review: 'rejected' },
    ],
    tax: OWN_TAX_ID,
  },
  {
    key: 'neighbour',
    proofs: [{ kind: 'photo', mimeType: 'image/jpeg', review: 'approved' }],
    tax: OTHER_TAX_ID,
  },
  { key: 'withoutProof', proofs: [], tax: OWN_TAX_ID },
]

function createStorage() {
  const reads: string[] = []
  return {
    reads,
    storage: {
      getObjectStream: async (input: { readonly bucket: string; readonly key: string }) => {
        reads.push(input.key)
        return new Response('x').body as ReadableStream<Uint8Array>
      },
    },
  }
}

describe('comprovantes de entrega no portal contra Postgres', () => {
  testWithPostgres('a lista sai no recorte, sem o canhoto recusado', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seed(database)
      const dependencies = {
        proofs: new DrizzleContractorDeliveryProofRepository(database.db),
        repository: new DrizzleContractorPortalRepository(database.db),
      }
      const list = createReadContractorDeliveryProofsUseCase(dependencies)

      const proofs = await list({ accessKey: world.keys.own ?? '', context: world.context })

      expect(proofs.map((proof) => [proof.position, proof.kind])).toEqual([
        [1, 'photo'],
        [2, 'signature'],
      ])
      for (const key of [world.keys.neighbour ?? '', `35${'9'.repeat(42)}`]) {
        await expect(list({ accessKey: key, context: world.context })).rejects.toBeInstanceOf(
          ContractorDeliveryNotFoundError,
        )
      }
      expect(
        await list({ accessKey: world.keys.withoutProof ?? '', context: world.context }),
      ).toEqual([])
    })
  })

  testWithPostgres('a imagem é a posição na lista da nota, e a do vizinho é 404', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seed(database)
      const { reads, storage } = createStorage()
      const read = createReadContractorDeliveryProofImageUseCase({
        proofs: new DrizzleContractorDeliveryProofRepository(database.db),
        repository: new DrizzleContractorPortalRepository(database.db),
        storage,
      })

      const image = await read({
        accessKey: world.keys.own ?? '',
        context: world.context,
        position: 2,
        size: 'thumbnail',
      })

      expect(image.mimeType).toBe('image/png')
      expect(reads).toEqual([world.objectKeys.own?.[1] ?? 'missing'])
      for (const input of [
        { accessKey: world.keys.own ?? '', position: 3 },
        { accessKey: world.keys.neighbour ?? '', position: 1 },
      ]) {
        await expect(
          read({ ...input, context: world.context, size: 'full' }),
        ).rejects.toBeInstanceOf(ContractorDeliveryNotFoundError)
      }
    })
  })

  testWithPostgres('o PDF do período junta só os comprovantes das notas dele', async () => {
    await withSharedDatabase(async (database) => {
      const world = await seed(database)
      const rendered: (readonly TripProofPdfBlock[])[] = []
      const exportPdf = createExportContractorProofPdfUseCase({
        clock: () => NOW,
        proofs: new DrizzleContractorDeliveryProofRepository(database.db),
        renderer: {
          render: async (input) => {
            rendered.push(input.blocks)
            return new Response('%PDF').body as ReadableStream<Uint8Array>
          },
        },
        report: {
          findExporterName: async () => undefined,
          findLetterhead: async () => ({ legalName: 'T', logoBytes: undefined, taxLine: '' }),
        },
        repository: new DrizzleContractorPortalRepository(database.db),
        storage: createStorage().storage,
      })
      const period = resolveContractorDeliveryPeriod({}, NOW)
      const oldPeriod = resolveContractorDeliveryPeriod(
        { from: '2026-01-01', to: '2026-01-31' },
        NOW,
      )
      if (period === null || oldPeriod === null) throw new Error('period')

      await exportPdf({ context: world.context, period })

      const lines = (rendered[0] ?? []).map((block) =>
        'infoLines' in block ? block.infoLines[0] : '',
      )
      expect(lines).toEqual([
        `NF-e ${world.numbers.own} · Série 1 · Canhoto 1 de 2`,
        `NF-e ${world.numbers.own} · Série 1 · Assinatura 2 de 2`,
      ])
      await expect(exportPdf({ context: world.context, period: oldPeriod })).rejects.toBeInstanceOf(
        ContractorDeliveryProofsEmptyError,
      )
    })
  })
})

async function seed(database: TestDatabase) {
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  const contractorId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const vehicleId = crypto.randomUUID()
  const tripId = crypto.randomUUID()
  const keys: Record<string, string> = {}
  const numbers: Record<string, string> = {}
  const objectKeys: Record<string, string[]> = {}
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 8)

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
  await database.db.insert(trips).values({ companyId, id: tripId, status: 'dispatched', vehicleId })
  await database.db.insert(nfeImports).values({
    companyId,
    correlationId: `correlation-proofs-${suffix}`,
    id: importId,
    idempotencyKey: `proofs-${suffix}`,
    requestFingerprint: `fingerprint-proofs-${suffix}`,
    requestedByUserId: userId,
    source: 'upload',
    status: 'completed',
  })

  for (const [index, note] of NOTES.entries()) {
    const documentId = crypto.randomUUID()
    const xmlObjectId = crypto.randomUUID()
    const stopId = crypto.randomUUID()
    const tripDocumentId = crypto.randomUUID()
    const eventId = crypto.randomUUID()
    const number = `96${String(index).padStart(4, '0')}`
    const accessKey = `35${String(index).padStart(2, '0')}${suffix.replace(/[^0-9]/gu, '1').padEnd(8, '1')}${'8'.repeat(32)}`
    keys[note.key] = accessKey
    numbers[note.key] = number
    await database.db.insert(storedObjects).values({
      bucket: 'integration',
      companyId,
      id: xmlObjectId,
      mimeType: 'application/xml',
      objectKey: `nfe/proofs-${suffix}-${number}.xml`,
      provider: 's3',
      purpose: 'nfe_document',
      sha256: String(index + 1).repeat(64),
      sizeBytes: 100n,
      status: 'final',
    })
    await database.db.insert(nfeDocuments).values({
      accessKey,
      authorizationProtocol: `protocol-${suffix}-${number}`,
      companyId,
      createdByUserId: userId,
      freightValue: '0.0000',
      id: documentId,
      importId,
      issuedAt: new Date('2026-11-20T06:00:00Z'),
      model: '55',
      number,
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
      legalName: 'Loja Exemplo',
      role: 'recipient',
      taxId: note.tax,
    })
    await database.db.insert(tripStops).values({
      addressKey: `stop-${suffix}-${number}`,
      companyId,
      id: stopId,
      label: 'Parada',
      sequence: BigInt(index + 1),
      tripId,
    })
    await database.db.insert(tripDocuments).values({
      companyId,
      deliveredAt: new Date('2026-11-25T10:00:00Z'),
      id: tripDocumentId,
      nfeDocumentId: documentId,
      separationStatus: 'delivered',
      stopId,
      tripId,
    })
    // O único (empresa, evento, tipo) deixa um canhoto por evento: o recusado vem de outro evento.
    const returnedEventId = crypto.randomUUID()
    await database.db.insert(tripStopEvents).values([
      { actorUserId: userId, companyId, id: eventId, kind: 'delivered', stopId, tripDocumentId },
      {
        actorUserId: userId,
        companyId,
        id: returnedEventId,
        kind: 'returned',
        stopId,
        tripDocumentId,
      },
    ])
    objectKeys[note.key] = []
    for (const [proofIndex, proof] of note.proofs.entries()) {
      const objectId = crypto.randomUUID()
      const objectKey = `proofs/${suffix}/${number}/${proofIndex}`
      objectKeys[note.key]?.push(objectKey)
      await database.db.insert(storedObjects).values({
        bucket: 'integration',
        companyId,
        id: objectId,
        mimeType: proof.mimeType,
        objectKey,
        provider: 's3',
        purpose: 'delivery_proof',
        sha256: String(proofIndex + 4).repeat(64),
        sizeBytes: 100n,
        status: 'final',
      })
      const isResolved = proof.review !== 'not_applicable'
      await database.db.insert(tripDeliveryProofs).values({
        actorUserId: userId,
        canhotoReview: proof.review,
        companyId,
        createdAt: new Date(`2026-11-25T10:0${proofIndex}:00Z`),
        id: crypto.randomUUID(),
        kind: proof.kind,
        objectId,
        stopEventId: proof.review === 'rejected' ? returnedEventId : eventId,
        ...(isResolved
          ? {
              canhotoReviewAt: new Date('2026-11-26T10:00:00Z'),
              canhotoReviewByUserId: userId,
              canhotoReviewOrigin: 'manual' as const,
            }
          : {}),
        ...(proof.review === 'rejected' ? { canhotoReviewReason: 'illegible' as const } : {}),
      })
    }
  }

  return {
    context: { companyId, membershipId, userId } as unknown as CompanyContext,
    keys,
    numbers,
    objectKeys,
  }
}

let shared: { readonly database: TestDatabase; readonly name: string } | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  const admin = new SQL(databaseUrl, { max: 1 })
  const name = `transportada_proofs_${crypto.randomUUID().replaceAll('-', '')}`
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
