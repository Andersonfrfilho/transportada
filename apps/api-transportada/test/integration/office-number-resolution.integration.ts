/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.4, contra Postgres real: número digitado no grupo do escritório → nota da empresa. O repositório é o
 * `DrizzleOfficeNumberResolutionRepository` de verdade; o documento do emitente nunca aparece na resposta.
 */
import { describe, expect } from 'bun:test'
import { eq } from 'drizzle-orm'

import { nfeDocuments, nfeParticipants } from '../../src/database/database.schema.js'
import { buildEmitterKey } from '../../src/whatsapp-commands/domain/document-selection.policy.js'
import { OfficeEmitterIndexOutOfRangeError } from '../../src/whatsapp-commands/domain/office-number-resolution.error.js'
import { DrizzleOfficeNumberResolutionRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-office-number-resolution.repository.js'
import {
  seedCompany,
  seedNfeDocument,
  testWithPostgres,
  withDisposableDatabase,
} from '../fixtures/trip-field-office-database.fixture.js'
import type { Company, TestDatabase } from '../fixtures/trip-field-office-database.fixture.js'
import { seedCteBatchLink } from '../fixtures/trip-report-database.fixture.js'

const ALFA = { name: 'Alfa Indústria Ltda', taxId: '11222333000181' }
const BETA = { name: 'Beta Comércio Ltda', taxId: '00111222000133' }
const PRODUTOR = { name: 'Produtor Rural Silva', taxId: '12345678909' }

type NoteSeed = {
  readonly emitter: { readonly name: string; readonly taxId: string }
  readonly number: string
  readonly series?: string
  readonly status?: 'authorized' | 'cancelled'
}

async function seedNote(database: TestDatabase, company: Company, seed: NoteSeed): Promise<string> {
  const documentId = await seedNfeDocument(database, company)
  await database.db
    .update(nfeDocuments)
    .set({ number: seed.number, series: seed.series ?? '1', status: seed.status ?? 'authorized' })
    .where(eq(nfeDocuments.id, documentId))
  await database.db.insert(nfeParticipants).values({
    companyId: company.companyId,
    documentId,
    legalName: seed.emitter.name,
    role: 'emitter',
    taxId: seed.emitter.taxId,
  })
  return documentId
}

async function withWorld(
  operation: (world: {
    readonly company: Company
    readonly database: TestDatabase
    readonly repository: DrizzleOfficeNumberResolutionRepository
  }) => Promise<void>,
): Promise<void> {
  await withDisposableDatabase(async (database) => {
    const company = await seedCompany(database)
    await operation({
      company,
      database,
      repository: new DrizzleOfficeNumberResolutionRepository(database.db),
    })
  })
}

describe('resolução de números do escritório (spec 355 T3.4)', () => {
  testWithPostgres('número único pendente vira resolved com o id da nota', async () => {
    await withWorld(async ({ company, database, repository }) => {
      const id = await seedNote(database, company, { emitter: ALFA, number: '1601' })
      const result = await repository.resolveNumbers({
        companyId: company.companyId,
        numbers: [1601],
      })
      expect(result.resolved.map((item) => [item.number, item.candidate.documentId])).toEqual([
        [1601, id],
      ])
      expect(result.ambiguous).toEqual([])
      expect(result.alreadyIssued).toEqual([])
      expect(result.notFound).toEqual([])
    })
  })

  testWithPostgres(
    'mesmo número em dois emitentes pendentes é ambíguo, com as opções de emitente',
    async () => {
      await withWorld(async ({ company, database, repository }) => {
        await seedNote(database, company, { emitter: ALFA, number: '1601' })
        await seedNote(database, company, { emitter: BETA, number: '1601' })
        const result = await repository.resolveNumbers({
          companyId: company.companyId,
          numbers: [1601],
        })
        expect(result.resolved).toEqual([])
        expect(result.ambiguous).toHaveLength(1)
        const [ambiguous] = result.ambiguous
        expect(ambiguous?.number).toBe(1601)
        expect(
          ambiguous?.candidates.map((item) => [
            item.emitterIndex,
            item.emitterName,
            item.taxIdLast4,
          ]),
        ).toEqual([
          [1, BETA.name, '0133'],
          [2, ALFA.name, '0181'],
        ])
      })
    },
  )

  testWithPostgres('emitterIndex desfaz a ambiguidade', async () => {
    await withWorld(async ({ company, database, repository }) => {
      await seedNote(database, company, { emitter: ALFA, number: '1601' })
      const beta = await seedNote(database, company, { emitter: BETA, number: '1601' })
      const result = await repository.resolveNumbers({
        companyId: company.companyId,
        emitterIndex: 1,
        numbers: [1601],
      })
      expect(result.ambiguous).toEqual([])
      expect(result.resolved.map((item) => item.candidate.documentId)).toEqual([beta])
    })
  })

  testWithPostgres('series desfaz a ambiguidade', async () => {
    await withWorld(async ({ company, database, repository }) => {
      await seedNote(database, company, { emitter: ALFA, number: '1601', series: '1' })
      const second = await seedNote(database, company, {
        emitter: ALFA,
        number: '1601',
        series: '2',
      })
      const open = await repository.resolveNumbers({
        companyId: company.companyId,
        numbers: [1601],
      })
      expect(open.ambiguous).toHaveLength(1)
      const result = await repository.resolveNumbers({
        companyId: company.companyId,
        numbers: [1601],
        series: '2',
      })
      expect(result.ambiguous).toEqual([])
      expect(result.resolved.map((item) => item.candidate.documentId)).toEqual([second])
    })
  })

  testWithPostgres('mesmo número em dois emitentes, um já com CT-e: não é ambíguo', async () => {
    await withWorld(async ({ company, database, repository }) => {
      const issued = await seedNote(database, company, { emitter: ALFA, number: '1601' })
      const pending = await seedNote(database, company, { emitter: BETA, number: '1601' })
      await seedCteBatchLink(database, { batchStatus: 'done', company, nfeDocumentId: issued })
      const result = await repository.resolveNumbers({
        companyId: company.companyId,
        numbers: [1601],
      })
      expect(result.ambiguous).toEqual([])
      expect(result.alreadyIssued).toEqual([])
      expect(result.resolved.map((item) => item.candidate.documentId)).toEqual([pending])
    })
  })

  testWithPostgres('inexistente é notFound; nota cancelada não conta', async () => {
    await withWorld(async ({ company, database, repository }) => {
      await seedNote(database, company, { emitter: ALFA, number: '1700', status: 'cancelled' })
      const result = await repository.resolveNumbers({
        companyId: company.companyId,
        numbers: [1699, 1700],
      })
      expect(result.notFound).toEqual([1699, 1700])
      expect(result.resolved).toEqual([])
    })
  })

  testWithPostgres(
    'já emitido (lote não cancelado) é alreadyIssued; lote cancelado volta a ser pendente',
    async () => {
      await withWorld(async ({ company, database, repository }) => {
        const issued = await seedNote(database, company, { emitter: ALFA, number: '1601' })
        const freed = await seedNote(database, company, { emitter: ALFA, number: '1602' })
        await seedCteBatchLink(database, { batchStatus: 'done', company, nfeDocumentId: issued })
        await seedCteBatchLink(database, {
          batchStatus: 'cancelled',
          company,
          nfeDocumentId: freed,
        })
        const result = await repository.resolveNumbers({
          companyId: company.companyId,
          numbers: [1601, 1602],
        })
        expect(result.alreadyIssued).toEqual([1601])
        expect(result.resolved.map((item) => item.candidate.documentId)).toEqual([freed])
      })
    },
  )

  testWithPostgres(
    'nota de outra empresa com o mesmo número nunca aparece nem gera ambiguidade',
    async () => {
      await withDisposableDatabase(async (database) => {
        const mine = await seedCompany(database)
        const other = await seedCompany(database)
        const own = await seedNote(database, mine, { emitter: ALFA, number: '1601' })
        await seedNote(database, other, { emitter: BETA, number: '1601' })
        await seedNote(database, other, { emitter: BETA, number: '1800' })
        const repository = new DrizzleOfficeNumberResolutionRepository(database.db)
        const result = await repository.resolveNumbers({
          companyId: mine.companyId,
          numbers: [1601, 1800],
        })
        expect(result.resolved.map((item) => item.candidate.documentId)).toEqual([own])
        expect(result.ambiguous).toEqual([])
        expect(result.notFound).toEqual([1800])
        expect(result.emitters.map((item) => item.name)).toEqual([ALFA.name])
      })
    },
  )

  testWithPostgres('emitentes em ordem estável por documento, sem o CNPJ/CPF inteiro', async () => {
    await withWorld(async ({ company, database, repository }) => {
      await seedNote(database, company, { emitter: ALFA, number: '1601' })
      await seedNote(database, company, { emitter: PRODUTOR, number: '1602' })
      await seedNote(database, company, { emitter: BETA, number: '1603' })
      const input = { companyId: company.companyId, numbers: [1603, 1602, 1601] }
      const first = await repository.resolveNumbers(input)
      const second = await repository.resolveNumbers({ ...input, numbers: [1601, 1602, 1603] })
      expect(first.emitters).toEqual(second.emitters)
      expect(first.emitters).toEqual([
        { emitterKey: buildEmitterKey(BETA.taxId), index: 1, name: BETA.name, taxIdLast4: '0133' },
        { emitterKey: buildEmitterKey(ALFA.taxId), index: 2, name: ALFA.name, taxIdLast4: '0181' },
        {
          emitterKey: buildEmitterKey(PRODUTOR.taxId),
          index: 3,
          name: PRODUTOR.name,
          taxIdLast4: '8909',
        },
      ])
      const serialized = JSON.stringify(first)
      for (const { taxId } of [ALFA, BETA, PRODUTOR]) expect(serialized).not.toContain(taxId)
    })
  })

  testWithPostgres('emitterIndex fora da lista é erro tipado', async () => {
    await withWorld(async ({ company, database, repository }) => {
      await seedNote(database, company, { emitter: ALFA, number: '1601' })
      for (const emitterIndex of [0, 2]) {
        const failure = await repository
          .resolveNumbers({ companyId: company.companyId, emitterIndex, numbers: [1601] })
          .catch((error: unknown) => error)
        expect(failure).toBeInstanceOf(OfficeEmitterIndexOutOfRangeError)
        expect((failure as OfficeEmitterIndexOutOfRangeError).reason).toBe(
          'emitter_index_out_of_range',
        )
      }
    })
  })
})
