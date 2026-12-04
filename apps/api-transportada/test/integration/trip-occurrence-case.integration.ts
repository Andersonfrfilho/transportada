/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 164 T12, contra Postgres real: a máquina inteira sobre linhas reais, as duas consultas do
 * portal (T9), o isolamento por empresa/contratante e a corrida das duas abas. `explain` das duas
 * consultas novas registrado no `evidence.md` da spec (RNF5).
 */
import { describe, expect } from 'bun:test'
import { and, eq } from 'drizzle-orm'

import {
  contractorPortalBindings,
  contractors,
  identityUsers,
  nfeParticipants,
  userCompanyMemberships,
} from '../../src/database/database.schema.js'
import { nfeDocuments, nfeProducts } from '../../src/database/nfe.schema.js'
import {
  companyOccurrenceTypes,
  tripDocuments,
  tripOccurrenceCaseEvents,
  tripOccurrenceCases,
} from '../../src/database/trip.schema.js'
import { persistSeparationOccurrenceWithAttachment } from '../../src/trips/application/persist-separation-occurrence-attachment.service.js'
import {
  OCCURRENCE_ITEM_QUANTITY_UNIT,
  TRIP_OCCURRENCE_STAGE,
} from '../../src/shared/trip-occurrence.constant.js'
import { DrizzleSeparationOccurrenceUnitOfWork } from '../../src/trips/infrastructure/drizzle-separation-occurrence.repository.js'
import { DrizzleOccurrenceCaseRepository } from '../../src/trips/infrastructure/drizzle-occurrence-case.repository.js'
import { DrizzleContractorPortalRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.js'
import {
  findContractorOccurrenceDetail,
  listContractorOccurrences,
} from '../../src/contractor-portal/infrastructure/contractor-occurrence.query.js'
import { createDecideOccurrenceCaseUseCase } from '../../src/contractor-portal/application/decide-occurrence-case.use-case.js'
import { OccurrenceCaseRedeliveryNotAllowedError } from '../../src/trips/domain/trip.error.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  fakeAttachmentStorage,
  JPEG_BYTES,
  seedCompany,
  seedTrip,
  testWithPostgres,
  withDisposableDatabase,
} from '../fixtures/trip-field-office-database.fixture.js'
import type {
  Company,
  SeededTrip,
  TestDatabase,
} from '../fixtures/trip-field-office-database.fixture.js'

const OWN_TAX_ID = '30290856000160'
const OTHER_TAX_ID = '12345678000190'

async function seedOccurrenceType(
  database: TestDatabase,
  company: Company,
  redeliveryPolicy: 'allowed' | 'blocked' | 'unset',
  name: string,
): Promise<string> {
  const id = crypto.randomUUID()
  await database.db.insert(companyOccurrenceTypes).values({
    active: true,
    companyId: company.companyId,
    id,
    name,
    notifies: false,
    redeliveryPolicy,
    stage: 'separation',
  })
  return id
}

async function registerOccurrence(
  database: TestDatabase,
  company: Company,
  trip: SeededTrip,
  occurrenceTypeId: string,
  redeliveryPolicy: 'allowed' | 'blocked',
) {
  const uploads: { objectId: string; objectKey: string }[] = []
  const registered = await persistSeparationOccurrenceWithAttachment({
    attachment: { bytes: JPEG_BYTES, mimeType: 'image/jpeg' },
    input: {
      actorUserId: company.userId,
      companyId: company.companyId,
      documentId: trip.documentId,
      /** Spec 166: a nota inteira, sem item apontado — nada a contar. */
      items: [],
      note: 'caixa com avaria visível',
      occurrenceTypeId,
      productCode: '',
      productCodes: [],
      redeliveryPolicy,
      stage: TRIP_OCCURRENCE_STAGE.separation,
      tripId: trip.tripId,
      typeName: 'Caixa violada',
    },
    newObjectId: () => crypto.randomUUID(),
    now: () => new Date('2026-09-22T12:00:00.000Z'),
    storage: fakeAttachmentStorage(uploads),
    unitOfWork: new DrizzleSeparationOccurrenceUnitOfWork(database.db, 'test-bucket'),
  })
  if (registered === null) throw new Error('EXPECTED_OCCURRENCE')
  return registered
}

/**
 * Amarra a nota da viagem ao contratante (o cadastro dele e o vínculo do portal) e devolve o
 * `CompanyContext` autenticado como aquela conta — molde de `seedPortal`
 * (`contractor-portal.integration.ts`).
 */
async function bindContractor(
  database: TestDatabase,
  company: Company,
  trip: SeededTrip,
  taxId: string,
  /** Spec 348 D21: as duas chaves da conversa — do cliente e do vínculo. Ligadas por padrão aqui. */
  conversation: { readonly client: boolean; readonly binding: boolean } = {
    binding: true,
    client: true,
  },
): Promise<CompanyContext> {
  const [tripDocument] = await database.db
    .select({ nfeDocumentId: tripDocuments.nfeDocumentId })
    .from(tripDocuments)
    .where(eq(tripDocuments.id, trip.documentId))
    .limit(1)
  if (tripDocument === undefined || tripDocument.nfeDocumentId === null) {
    throw new Error('EXPECTED_TRIP_DOCUMENT')
  }
  const nfeDocumentId = tripDocument.nfeDocumentId

  const contractorId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()

  await database.db.insert(identityUsers).values({ id: userId, status: 'active' })
  await database.db
    .insert(userCompanyMemberships)
    .values({ companyId: company.companyId, id: membershipId, status: 'active', userId })
  await database.db.insert(contractors).values({
    companyId: company.companyId,
    displayName: 'Spani Atacadista',
    id: contractorId,
    portalConversationEnabled: conversation.client,
    taxId,
  })
  await database.db.insert(nfeParticipants).values({
    companyId: company.companyId,
    documentId: nfeDocumentId,
    id: crypto.randomUUID(),
    legalName: 'Participante',
    role: 'recipient',
    taxId,
  })
  await database.db.insert(contractorPortalBindings).values({
    companyId: company.companyId,
    contractorId,
    conversationEnabled: conversation.binding,
    id: crypto.randomUUID(),
    membershipId,
  })

  return { companyId: company.companyId, membershipId, userId } as unknown as CompanyContext
}

function buildPortalUseCase(database: TestDatabase) {
  const cases = new DrizzleOccurrenceCaseRepository(database.db)
  const repository = new DrizzleContractorPortalRepository(database.db)
  return {
    cases,
    useCase: createDecideOccurrenceCaseUseCase({
      cases: { transition: (input) => cases.transition(input) },
      occurrences: {
        findDetail: (input) => findContractorOccurrenceDetail(database.db, input),
        list: (input) => listContractorOccurrences(database.db, input),
      },
      repository,
    }),
  }
}

describe('a tratativa contra Postgres (spec 164 T12)', () => {
  testWithPostgres('a máquina inteira e o isolamento do portal, sobre linhas reais', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const trip = await seedTrip(database, company, 'in_transit')
      const typeId = await seedOccurrenceType(database, company, 'allowed', 'Caixa violada')
      const occurrence = await registerOccurrence(database, company, trip, typeId, 'allowed')

      const otherCompany = await seedCompany(database)
      const otherTrip = await seedTrip(database, otherCompany, 'in_transit')
      const otherTypeId = await seedOccurrenceType(
        database,
        otherCompany,
        'allowed',
        'Caixa violada',
      )
      const otherOccurrence = await registerOccurrence(
        database,
        otherCompany,
        otherTrip,
        otherTypeId,
        'allowed',
      )

      const contractorContext = await bindContractor(database, company, trip, OWN_TAX_ID)
      await bindContractor(database, otherCompany, otherTrip, OTHER_TAX_ID)

      const { cases, useCase } = buildPortalUseCase(database)

      // `recorded`: ainda não visível ao portal.
      expect(await useCase.list({ context: contractorContext })).toHaveLength(0)

      await cases.transition({
        action: 'review',
        actorKind: 'internal',
        actorUserId: company.userId,
        caseId: (await findCaseId(database, company.companyId, occurrence.id)) ?? '',
        companyId: company.companyId,
        note: '',
      })
      // `under_review`: ainda invisível.
      expect(await useCase.list({ context: contractorContext })).toHaveLength(0)

      await cases.transition({
        action: 'contractor_submission',
        actorKind: 'internal',
        actorUserId: company.userId,
        caseId: (await findCaseId(database, company.companyId, occurrence.id)) ?? '',
        companyId: company.companyId,
        note: '',
      })

      // `awaiting_contractor`: agora visível — e só a do próprio contratante.
      const visible = await useCase.list({ context: contractorContext })
      expect(visible.map((item) => item.occurrenceId)).toEqual([occurrence.id])
      expect(visible[0]?.caseStatus).toBe('awaiting_contractor')
      /** Quem pegou é dado da equipe: o portal da contratante nunca o recebe (contrato negativo). */
      expect(JSON.stringify(visible)).not.toContain('takenBy')

      // A ocorrência da outra empresa/contratante nunca aparece, mesmo com o mesmo estado.
      const otherCaseId = await findCaseId(database, otherCompany.companyId, otherOccurrence.id)
      if (otherCaseId === null) throw new Error('EXPECTED_OTHER_CASE')
      await cases.transition({
        action: 'review',
        actorKind: 'internal',
        actorUserId: otherCompany.userId,
        caseId: otherCaseId,
        companyId: otherCompany.companyId,
        note: '',
      })
      await cases.transition({
        action: 'contractor_submission',
        actorKind: 'internal',
        actorUserId: otherCompany.userId,
        caseId: otherCaseId,
        companyId: otherCompany.companyId,
        note: '',
      })
      expect(
        (await useCase.list({ context: contractorContext })).map((item) => item.occurrenceId),
      ).toEqual([occurrence.id])

      // Decide: converge em repetição, e recusa decisão diferente sobre `decided`.
      const decided = await useCase.decide({
        context: contractorContext,
        kind: 'redelivery_authorized',
        occurrenceId: occurrence.id,
      })
      expect(decided.kind).toBe('changed')
      expect(decided.status).toBe('decided')

      const converged = await useCase.decide({
        context: contractorContext,
        kind: 'redelivery_authorized',
        occurrenceId: occurrence.id,
      })
      expect(converged.kind).toBe('unchanged')

      await expect(
        useCase.decide({
          context: contractorContext,
          kind: 'goods_paid',
          note: 'mudou de ideia',
          occurrenceId: occurrence.id,
        }),
      ).rejects.toMatchObject({ status: 409 })

      // Um evento de decisão só — a convergência não escreveu de novo.
      const decideEvents = await database.db
        .select({ id: tripOccurrenceCaseEvents.id })
        .from(tripOccurrenceCaseEvents)
        .where(
          and(
            eq(tripOccurrenceCaseEvents.companyId, company.companyId),
            eq(tripOccurrenceCaseEvents.toStatus, 'decided'),
          ),
        )
      expect(decideEvents).toHaveLength(1)

      /**
       * ⚠️ O 409 acima passou pelo atalho do caso de uso, que lê **fora** da transação — duas abas
       * simultâneas passariam as duas por ele. Aqui a decisão divergente vai direto ao escritor
       * único, como a corrida faria: a máquina responde `unchanged` (o destino já foi alcançado) e
       * é o escritor que precisa recusar. Sem isso, a segunda decisão sumia com 200.
       */
      await expect(
        cases.transition({
          action: 'decide',
          actorKind: 'contractor',
          actorUserId: contractorContext.userId,
          caseId: (await findCaseId(database, company.companyId, occurrence.id)) ?? '',
          companyId: company.companyId,
          decisionKind: 'goods_paid',
          decisionNote: 'pela porta dos fundos',
          note: 'pela porta dos fundos',
        }),
      ).rejects.toMatchObject({ code: 'OCCURRENCE_CASE_DECISION_CONFLICT', status: 409 })

      // E a decisão gravada continua sendo a primeira.
      const [stored] = await database.db
        .select({ kind: tripOccurrenceCases.decisionKind })
        .from(tripOccurrenceCases)
        .where(
          and(
            eq(tripOccurrenceCases.companyId, company.companyId),
            eq(tripOccurrenceCases.occurrenceId, occurrence.id),
          ),
        )
      expect(stored?.kind).toBe('redelivery_authorized')
    })
  })

  testWithPostgres('a corrida das duas abas na decisão converge sem duplicar evento', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const trip = await seedTrip(database, company, 'in_transit')
      const typeId = await seedOccurrenceType(database, company, 'allowed', 'Caixa violada')
      const occurrence = await registerOccurrence(database, company, trip, typeId, 'allowed')
      const contractorContext = await bindContractor(database, company, trip, OWN_TAX_ID)

      const { cases, useCase } = buildPortalUseCase(database)
      const caseId = await findCaseId(database, company.companyId, occurrence.id)
      if (caseId === null) throw new Error('EXPECTED_CASE')

      await cases.transition({
        action: 'review',
        actorKind: 'internal',
        actorUserId: company.userId,
        caseId,
        companyId: company.companyId,
        note: '',
      })
      await cases.transition({
        action: 'contractor_submission',
        actorKind: 'internal',
        actorUserId: company.userId,
        caseId,
        companyId: company.companyId,
        note: '',
      })

      const [first, second] = await Promise.all([
        useCase.decide({
          context: contractorContext,
          kind: 'other',
          note: 'ok',
          occurrenceId: occurrence.id,
        }),
        useCase.decide({
          context: contractorContext,
          kind: 'other',
          note: 'ok',
          occurrenceId: occurrence.id,
        }),
      ])

      const kinds = [first.kind, second.kind].sort()
      expect(kinds).toEqual(['changed', 'unchanged'])

      const decideEvents = await database.db
        .select({ id: tripOccurrenceCaseEvents.id })
        .from(tripOccurrenceCaseEvents)
        .where(
          and(
            eq(tripOccurrenceCaseEvents.companyId, company.companyId),
            eq(tripOccurrenceCaseEvents.toStatus, 'decided'),
          ),
        )
      expect(decideEvents).toHaveLength(1)
    })
  })
})

describe('a nota, os itens e a observação no portal (spec 164 RF13)', () => {
  testWithPostgres('a listagem e o detalhe trazem o que falta e nada além disso', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const trip = await seedTrip(database, company, 'in_transit')

      const [tripDocument] = await database.db
        .select({ nfeDocumentId: tripDocuments.nfeDocumentId })
        .from(tripDocuments)
        .where(eq(tripDocuments.id, trip.documentId))
        .limit(1)
      if (tripDocument === undefined || tripDocument.nfeDocumentId === null) {
        throw new Error('EXPECTED_TRIP_DOCUMENT')
      }
      const nfeDocumentId = tripDocument.nfeDocumentId

      const [nfeDocument] = await database.db
        .select({
          accessKey: nfeDocuments.accessKey,
          number: nfeDocuments.number,
          series: nfeDocuments.series,
        })
        .from(nfeDocuments)
        .where(eq(nfeDocuments.id, nfeDocumentId))
        .limit(1)
      if (nfeDocument === undefined) throw new Error('EXPECTED_NFE_DOCUMENT')

      const productCode = 'PROD-01'
      await database.db.insert(nfeProducts).values({
        cfop: '5102',
        code: productCode,
        commercialUnit: 'UN',
        companyId: company.companyId,
        description: 'Caixa de parafusos',
        documentId: nfeDocumentId,
        ncm: '84713012',
        ordinal: 1n,
        quantity: '4.0000',
        totalValue: '1000.0000',
        unitValue: '250.0000',
      })

      const typeId = await seedOccurrenceType(database, company, 'allowed', 'Caixa violada')
      const uploads: { objectId: string; objectKey: string }[] = []
      const registered = await persistSeparationOccurrenceWithAttachment({
        attachment: { bytes: JPEG_BYTES, mimeType: 'image/jpeg' },
        input: {
          actorUserId: company.userId,
          companyId: company.companyId,
          documentId: trip.documentId,
          items: [
            { code: productCode, quantity: '2.0000', unit: OCCURRENCE_ITEM_QUANTITY_UNIT.unit },
          ],
          note: 'caixa com avaria visível',
          occurrenceTypeId: typeId,
          productCode: '',
          productCodes: [productCode],
          redeliveryPolicy: 'allowed',
          stage: TRIP_OCCURRENCE_STAGE.separation,
          tripId: trip.tripId,
          typeName: 'Caixa violada',
        },
        newObjectId: () => crypto.randomUUID(),
        now: () => new Date('2026-09-22T12:00:00.000Z'),
        storage: fakeAttachmentStorage(uploads),
        unitOfWork: new DrizzleSeparationOccurrenceUnitOfWork(database.db, 'test-bucket'),
      })
      if (registered === null) throw new Error('EXPECTED_OCCURRENCE')

      const contractorContext = await bindContractor(database, company, trip, OWN_TAX_ID)
      const { cases, useCase } = buildPortalUseCase(database)
      const caseId = await findCaseId(database, company.companyId, registered.id)
      if (caseId === null) throw new Error('EXPECTED_CASE')

      await cases.transition({
        action: 'review',
        actorKind: 'internal',
        actorUserId: company.userId,
        caseId,
        companyId: company.companyId,
        note: '',
      })
      await cases.transition({
        action: 'contractor_submission',
        actorKind: 'internal',
        actorUserId: company.userId,
        caseId,
        companyId: company.companyId,
        note: '',
      })

      const [listed] = await useCase.list({ context: contractorContext })
      if (listed === undefined) throw new Error('EXPECTED_LISTED_OCCURRENCE')

      expect(listed.nfeNumber).toBe(nfeDocument.number)
      expect(listed.nfeSeries).toBe(nfeDocument.series)
      expect(listed.nfeAccessKey).toBe(nfeDocument.accessKey)
      expect(listed.note).toBe('caixa com avaria visível')
      expect(listed.items).toEqual([
        { code: productCode, description: 'Caixa de parafusos', quantity: '2.000', unit: 'unit' },
      ])

      // Contrato negativo: nada além do que RF13 pede sai da listagem.
      expect(Object.keys(listed).sort()).toEqual(
        [
          'caseStatus',
          'decidedAt',
          'decisionKind',
          'deliveredToDriverAt',
          'firstResponseAt',
          'items',
          'nfeAccessKey',
          'nfeNumber',
          'nfeSeries',
          'note',
          'occurrenceId',
          'occurrenceTypeName',
          'openedAt',
          'resolvedAt',
          'stage',
        ].sort(),
      )
      expect(Object.keys(listed.items[0] ?? {}).sort()).toEqual(
        ['code', 'description', 'quantity', 'unit'].sort(),
      )
    })
  })

  /**
   * Revisão final (B2): a RF7 é sobre **os itens da ocorrência**, não sobre o acerto. O acerto só
   * pode ser gravado depois da decisão, que vem depois do envio — condicionar o envio a ele fazia
   * de `blocked` um beco sem saída, e a tratativa nunca chegava à contratante.
   */
  testWithPostgres(
    'RF7 — `blocked` pergunta quando a ocorrência aponta item, e cala quando aponta a nota inteira',
    async () => {
      await withDisposableDatabase(async (database) => {
        const company = await seedCompany(database)
        const trip = await seedTrip(database, company, 'in_transit')
        const cases = new DrizzleOccurrenceCaseRepository(database.db)

        const wholeDocumentTypeId = await seedOccurrenceType(
          database,
          company,
          'blocked',
          'Extravio total',
        )
        const wholeDocument = await registerOccurrence(
          database,
          company,
          trip,
          wholeDocumentTypeId,
          'blocked',
        )
        const wholeDocumentCaseId = await findCaseId(database, company.companyId, wholeDocument.id)
        if (wholeDocumentCaseId === null) throw new Error('EXPECTED_CASE')

        await cases.transition({
          action: 'review',
          actorKind: 'internal',
          actorUserId: company.userId,
          caseId: wholeDocumentCaseId,
          companyId: company.companyId,
          note: '',
        })

        let refused: unknown
        try {
          await cases.transition({
            action: 'contractor_submission',
            actorKind: 'internal',
            actorUserId: company.userId,
            caseId: wholeDocumentCaseId,
            companyId: company.companyId,
            note: '',
          })
        } catch (error) {
          refused = error
        }
        expect(refused).toBeInstanceOf(OccurrenceCaseRedeliveryNotAllowedError)

        const [tripDocument] = await database.db
          .select({ nfeDocumentId: tripDocuments.nfeDocumentId })
          .from(tripDocuments)
          .where(eq(tripDocuments.id, trip.documentId))
          .limit(1)
        if (tripDocument === undefined || tripDocument.nfeDocumentId === null) {
          throw new Error('EXPECTED_TRIP_DOCUMENT')
        }

        const productCode = 'PROD-77'
        await database.db.insert(nfeProducts).values({
          cfop: '5102',
          code: productCode,
          commercialUnit: 'UN',
          companyId: company.companyId,
          description: 'Caixa de parafusos',
          documentId: tripDocument.nfeDocumentId,
          ncm: '84713012',
          ordinal: 1n,
          quantity: '4.0000',
          totalValue: '1000.0000',
          unitValue: '250.0000',
        })

        const itemTypeId = await seedOccurrenceType(database, company, 'blocked', 'Caixa violada')
        const withItem = await persistSeparationOccurrenceWithAttachment({
          attachment: { bytes: JPEG_BYTES, mimeType: 'image/jpeg' },
          input: {
            actorUserId: company.userId,
            companyId: company.companyId,
            documentId: trip.documentId,
            items: [
              { code: productCode, quantity: '2.0000', unit: OCCURRENCE_ITEM_QUANTITY_UNIT.unit },
            ],
            note: 'caixa com avaria visível',
            occurrenceTypeId: itemTypeId,
            productCode: '',
            productCodes: [productCode],
            redeliveryPolicy: 'blocked',
            stage: TRIP_OCCURRENCE_STAGE.separation,
            tripId: trip.tripId,
            typeName: 'Caixa violada',
          },
          newObjectId: () => crypto.randomUUID(),
          now: () => new Date('2026-09-22T12:30:00.000Z'),
          storage: fakeAttachmentStorage([]),
          unitOfWork: new DrizzleSeparationOccurrenceUnitOfWork(database.db, 'test-bucket'),
        })
        if (withItem === null) throw new Error('EXPECTED_OCCURRENCE')

        const withItemCaseId = await findCaseId(database, company.companyId, withItem.id)
        if (withItemCaseId === null) throw new Error('EXPECTED_CASE')

        await cases.transition({
          action: 'review',
          actorKind: 'internal',
          actorUserId: company.userId,
          caseId: withItemCaseId,
          companyId: company.companyId,
          note: '',
        })
        const submitted = await cases.transition({
          action: 'contractor_submission',
          actorKind: 'internal',
          actorUserId: company.userId,
          caseId: withItemCaseId,
          companyId: company.companyId,
          note: '',
        })
        expect(submitted).toEqual({ kind: 'changed', status: 'awaiting_contractor' })
      })
    },
  )
})

async function findCaseId(
  database: TestDatabase,
  companyId: string,
  occurrenceId: string,
): Promise<string | null> {
  return new DrizzleOccurrenceCaseRepository(database.db).findIdByOccurrenceId({
    companyId,
    occurrenceId,
  })
}

describe('a decisão só para contratante autorizada (spec 348 T4b, D21)', () => {
  for (const conversation of [
    { binding: false, client: false },
    { binding: true, client: false },
    { binding: false, client: true },
  ] as const) {
    testWithPostgres(
      `cliente ${conversation.client ? 'ligado' : 'desligado'} e vínculo ${conversation.binding ? 'ligado' : 'desligado'}: vê a ocorrência, decidir é 403`,
      async () => {
        await withDisposableDatabase(async (database) => {
          const company = await seedCompany(database)
          const trip = await seedTrip(database, company, 'in_transit')
          const typeId = await seedOccurrenceType(database, company, 'allowed', 'Caixa violada')
          const occurrence = await registerOccurrence(database, company, trip, typeId, 'allowed')
          const contractorContext = await bindContractor(
            database,
            company,
            trip,
            OWN_TAX_ID,
            conversation,
          )

          const { cases, useCase } = buildPortalUseCase(database)
          const caseId = await findCaseId(database, company.companyId, occurrence.id)
          if (caseId === null) throw new Error('EXPECTED_CASE')
          for (const action of ['review', 'contractor_submission'] as const) {
            await cases.transition({
              action,
              actorKind: 'internal',
              actorUserId: company.userId,
              caseId,
              companyId: company.companyId,
              note: '',
            })
          }

          // D22: consultar continua para toda contratante.
          expect(
            (await useCase.list({ context: contractorContext })).map((item) => item.occurrenceId),
          ).toEqual([occurrence.id])

          await expect(
            useCase.decide({
              context: contractorContext,
              kind: 'redelivery_authorized',
              occurrenceId: occurrence.id,
            }),
          ).rejects.toMatchObject({ code: 'CONTRACTOR_CONVERSATION_NOT_AUTHORIZED', status: 403 })

          const [stored] = await database.db
            .select({ status: tripOccurrenceCases.status })
            .from(tripOccurrenceCases)
            .where(eq(tripOccurrenceCases.id, caseId))
          expect(stored?.status).toBe('awaiting_contractor')

          const permissions = await new DrizzleContractorPortalRepository(
            database.db,
          ).readPermissions({ context: contractorContext })
          expect(permissions).toEqual({ occurrenceConversation: false })
        })
      },
    )
  }

  testWithPostgres('cliente e vínculo ligados: a tela recebe a permissão ligada', async () => {
    await withDisposableDatabase(async (database) => {
      const company = await seedCompany(database)
      const trip = await seedTrip(database, company, 'in_transit')
      const contractorContext = await bindContractor(database, company, trip, OWN_TAX_ID)

      const permissions = await new DrizzleContractorPortalRepository(database.db).readPermissions({
        context: contractorContext,
      })
      expect(permissions).toEqual({ occurrenceConversation: true })
    })
  })
})
