/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.3 — a fila de perguntas do assistente contra Postgres: a pergunta sem resposta é gravada com o
 * contratante do recorte, a mesma pergunta do mesmo usuário em 24 h não duplica (pendente nunca duplica), a pergunta
 * de outro usuário ou de outra empresa não aparece nem pode ser marcada como lida, o recurso desligado é 404 e o
 * texto não aparece no log (CA09).
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'

import { DrizzleContractorPortalSettingsRepository } from '../../src/companies/infrastructure/drizzle-contractor-portal-settings.repository.js'
import {
  createAskContractorAssistantUseCase,
  createListMyContractorAssistantQuestionsUseCase,
  createMarkContractorAssistantAnswerReadUseCase,
} from '../../src/contractor-portal/application/ask-contractor-assistant.use-case.js'
import { createContractorAssistantCityCache } from '../../src/contractor-portal/application/assistant/contractor-assistant-city-cache.service.js'
import { createContractorAssistantResponder } from '../../src/contractor-portal/application/assistant/contractor-assistant-responder.service.js'
import { createAskContractorAssistant } from '../../src/contractor-portal/application/assistant/contractor-assistant.service.js'
import { DrizzleContractorAssistantQuestionRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-assistant-question.repository.js'
import { DrizzleContractorAssistantRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-assistant.repository.js'
import { companyContractorPortalSettings } from '../../src/database/company-contractor-portal-settings.schema.js'
import { contractors } from '../../src/database/database.schema.js'
import { contractorAssistantQuestions } from '../../src/database/contractor-assistant-question.schema.js'
import { contractorPortalBindings } from '../../src/database/client-portal.schema.js'
import { identityUsers, userCompanyMemberships } from '../../src/database/identity.schema.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import { ApiError } from '../../src/shared/api.error.js'
import {
  openSharedWorldDatabase,
  seedPortalWorld,
  type PortalWorld,
  type SharedWorldDatabase,
  type WorldNote,
} from '../fixtures/contractor-portal-world.fixture.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

const START = new Date('2026-12-02T12:00:00.000Z')
const HOUR_MS = 60 * 60 * 1000
const NOTES: readonly WorldNote[] = [
  {
    city: 'Campinas',
    issuedAt: '2026-11-20T10:00:00Z',
    recipientName: 'Mercado Aurora',
    recipientTax: '11111111000191',
  },
]
const SECRET = 'Qual o valor do FRETE do Zeferino?'

let shared: SharedWorldDatabase | undefined
let own: PortalWorld
let other: PortalWorld
let colleague: CompanyContext
let now = START
const logs: unknown[] = []

function buildUseCases(database: SharedWorldDatabase['database']) {
  const data = new DrizzleContractorAssistantRepository(database.db)
  const questions = new DrizzleContractorAssistantQuestionRepository(database.db)
  const settings = new DrizzleContractorPortalSettingsRepository(database.db)
  const responder = createContractorAssistantResponder({ data })
  const clock = () => now
  const logger = {
    error: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    info: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    warn: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
  }
  return {
    ask: createAskContractorAssistantUseCase({
      ask: createAskContractorAssistant({
        cities: createContractorAssistantCityCache({ source: data.listScopeCities }),
        clock,
        responder,
      }),
      clock,
      logger,
      newId: () => Bun.randomUUIDv7(),
      portal: own.repository,
      questions,
      responder,
      settings,
    }),
    listMine: createListMyContractorAssistantQuestionsUseCase({
      portal: own.repository,
      questions,
      settings,
    }),
    markRead: createMarkContractorAssistantAnswerReadUseCase({
      clock,
      portal: own.repository,
      questions,
      settings,
    }),
  }
}

async function askText(context: CompanyContext, text: string) {
  const useCases = buildUseCases(shared!.database)
  return useCases.ask({
    context,
    correlationId: 'correlation-assistant',
    question: { kind: 'text', text },
  })
}

async function questionIdOf(context: CompanyContext, text: string): Promise<string> {
  const result = await askText(context, text)
  if (result.outcome !== 'unanswered' || result.questionId === null) {
    throw new Error('expected a queued question')
  }
  return result.questionId
}

async function rowsOf(companyId: string) {
  return shared!.database.db
    .select()
    .from(contractorAssistantQuestions)
    .where(eq(contractorAssistantQuestions.companyId, companyId))
}

async function answer(questionId: string, at: Date): Promise<void> {
  await shared!.database.db
    .update(contractorAssistantQuestions)
    .set({
      answerText: 'Resposta da equipe.',
      answeredAt: at,
      answeredByUserId: own.context.userId,
      handledAt: at,
      status: 'answered',
    })
    .where(eq(contractorAssistantQuestions.id, questionId))
}

async function expectNotFound(promise: Promise<unknown>): Promise<void> {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  )
  expect(error).toBeInstanceOf(ApiError)
  expect((error as ApiError).status).toBe(404)
}

describe('fila de perguntas do assistente contra Postgres (spec 354 T4.3)', () => {
  beforeAll(async () => {
    if (databaseUrl === undefined) return
    shared = await openSharedWorldDatabase(databaseUrl, 'transportada_portal_questions')
    own = await seedPortalWorld(shared.database, NOTES)
    other = await seedPortalWorld(shared.database, NOTES)
    const { db } = shared.database
    await db.insert(companyContractorPortalSettings).values([
      { assistantEnabled: true, companyId: own.companyId },
      { assistantEnabled: true, companyId: other.companyId },
    ])
    // Outro usuário da mesma empresa, com o mesmo vínculo de contratante.
    const userId = crypto.randomUUID()
    const membershipId = crypto.randomUUID()
    await db.insert(identityUsers).values({ id: userId, status: 'active' })
    await db
      .insert(userCompanyMemberships)
      .values({ companyId: own.companyId, id: membershipId, status: 'active', userId })
    await db.insert(contractorPortalBindings).values({
      companyId: own.companyId,
      contractorId: own.scope.contractorIds[0] ?? '',
      id: crypto.randomUUID(),
      membershipId,
    })
    colleague = { ...own.context, membershipId, userId }
  })

  afterAll(async () => {
    await shared?.close()
  })

  testWithPostgres(
    'grava a pergunta com o contratante do recorte e o texto da pessoa',
    async () => {
      now = START
      const questionId = await questionIdOf(own.context, SECRET)
      const [row] = (await rowsOf(own.companyId)).filter((item) => item.id === questionId)
      expect(row).toMatchObject({
        askedByUserId: own.context.userId,
        contractorId: own.scope.contractorIds[0],
        membershipId: own.context.membershipId,
        normalizedText: 'qual o valor do frete do zeferino',
        signature: 'frete valor zeferino',
        status: 'pending',
        text: SECRET,
      })
      expect(row?.tokens).toEqual(['qual', 'o', 'valor', 'do', 'frete', 'do', 'zeferino'])
    },
  )

  testWithPostgres(
    'a mesma pergunta normalizada não duplica; pendente nunca, tratada só em 24 h',
    async () => {
      now = START
      const first = await questionIdOf(own.context, 'Quem é o motorista da Ana?')
      now = new Date(START.getTime() + 2 * HOUR_MS)
      expect(await questionIdOf(own.context, '  quem e o MOTORISTA da ana ')).toBe(first)

      // Pendente há mais de 24 h continua sendo a mesma: a equipe ainda não viu.
      now = new Date(START.getTime() + 30 * HOUR_MS)
      expect(await questionIdOf(own.context, 'Quem é o motorista da Ana?')).toBe(first)

      // Respondida: dentro de 24 h da pergunta, devolve a mesma; depois, vira pergunta nova.
      await answer(first, new Date(START.getTime() + 31 * HOUR_MS))
      now = new Date(START.getTime() + 20 * HOUR_MS)
      expect(await questionIdOf(own.context, 'Quem é o motorista da Ana?')).toBe(first)
      now = new Date(START.getTime() + 25 * HOUR_MS)
      const second = await questionIdOf(own.context, 'Quem é o motorista da Ana?')
      expect(second).not.toBe(first)

      const rows = (await rowsOf(own.companyId)).filter(
        (row) => row.normalizedText === 'quem e o motorista da ana',
      )
      expect(rows).toHaveLength(2)
    },
  )

  testWithPostgres(
    'outro usuário da mesma empresa pergunta o mesmo e ganha a própria pergunta',
    async () => {
      now = START
      const mine = await questionIdOf(own.context, 'Qual o CNPJ da transportadora?')
      const theirs = await questionIdOf(colleague, 'Qual o CNPJ da transportadora?')
      expect(theirs).not.toBe(mine)
    },
  )

  testWithPostgres(
    'minhas perguntas: só as do próprio usuário, com a resposta da equipe',
    async () => {
      now = START
      const questionId = await questionIdOf(own.context, 'Vocês entregam no sábado?')
      await answer(questionId, new Date(START.getTime() + HOUR_MS))
      const useCases = buildUseCases(shared!.database)

      const mine = await useCases.listMine({ context: own.context })
      const theirs = await useCases.listMine({ context: colleague })
      const listedIds = mine.map((item) => item.id)
      expect(listedIds).toContain(questionId)
      expect(theirs.map((item) => item.id)).not.toContain(questionId)
      expect(mine.find((item) => item.id === questionId)).toEqual({
        answer: 'Resposta da equipe.',
        answerReadAt: null,
        answeredAt: new Date(START.getTime() + HOUR_MS).toISOString(),
        askedAt: START.toISOString(),
        id: questionId,
        status: 'answered',
        text: 'Vocês entregam no sábado?',
      })
    },
  )

  testWithPostgres(
    'marcar lida: só o dono; de outro usuário ou de outra empresa é 404 e não marca',
    async () => {
      now = START
      const questionId = await questionIdOf(own.context, 'Tem entrega no feriado?')
      await answer(questionId, START)
      const useCases = buildUseCases(shared!.database)

      await expectNotFound(useCases.markRead({ context: colleague, questionId }))
      await expectNotFound(useCases.markRead({ context: other.context, questionId }))
      expect(
        (await useCases.listMine({ context: other.context })).map((item) => item.id),
      ).not.toContain(questionId)
      const [unread] = (await rowsOf(own.companyId)).filter((row) => row.id === questionId)
      expect(unread?.answerReadAt).toBeNull()

      now = new Date(START.getTime() + HOUR_MS)
      await useCases.markRead({ context: own.context, questionId })
      now = new Date(START.getTime() + 2 * HOUR_MS)
      await useCases.markRead({ context: own.context, questionId })
      const [read] = (await rowsOf(own.companyId)).filter((row) => row.id === questionId)
      expect(read?.answerReadAt?.toISOString()).toBe(
        new Date(START.getTime() + HOUR_MS).toISOString(),
      )
    },
  )

  testWithPostgres(
    'vínculo que mudou de A para B: as perguntas de A não são lidas nem marcadas (T5.2 B3)',
    async () => {
      const { db } = shared!.database
      now = START
      const userId = crypto.randomUUID()
      const membershipId = crypto.randomUUID()
      const bindingId = crypto.randomUUID()
      const contractorBId = crypto.randomUUID()
      await db.insert(identityUsers).values({ id: userId, status: 'active' })
      await db
        .insert(userCompanyMemberships)
        .values({ companyId: own.companyId, id: membershipId, status: 'active', userId })
      await db.insert(contractorPortalBindings).values({
        companyId: own.companyId,
        contractorId: own.scope.contractorIds[0] ?? '',
        id: bindingId,
        membershipId,
      })
      const mover: CompanyContext = { ...own.context, membershipId, userId }
      const questionId = await questionIdOf(mover, 'Tem fila de espera para entrega?')
      await answer(questionId, START)
      const useCases = buildUseCases(shared!.database)
      expect((await useCases.listMine({ context: mover })).map((item) => item.id)).toContain(
        questionId,
      )

      await db.insert(contractors).values({
        companyId: own.companyId,
        displayName: 'Outro contratante',
        id: contractorBId,
        taxId: '55555555000155',
      })
      await db.delete(contractorPortalBindings).where(eq(contractorPortalBindings.id, bindingId))
      await db.insert(contractorPortalBindings).values({
        companyId: own.companyId,
        contractorId: contractorBId,
        id: crypto.randomUUID(),
        membershipId,
      })

      expect((await useCases.listMine({ context: mover })).map((item) => item.id)).not.toContain(
        questionId,
      )
      await expectNotFound(useCases.markRead({ context: mover, questionId }))
    },
  )

  testWithPostgres('marcar lida a pendente não muda nada e não é erro', async () => {
    now = START
    const questionId = await questionIdOf(own.context, 'Posso mudar o endereço de entrega?')
    await buildUseCases(shared!.database).markRead({ context: own.context, questionId })
    const [row] = (await rowsOf(own.companyId)).filter((item) => item.id === questionId)
    expect(row?.answerReadAt).toBeNull()
    expect(row?.status).toBe('pending')
  })

  testWithPostgres('recurso desligado na empresa: 404 e nada gravado', async () => {
    await shared!.database.db
      .update(companyContractorPortalSettings)
      .set({ assistantEnabled: false })
      .where(eq(companyContractorPortalSettings.companyId, other.companyId))
    const useCases = buildUseCases(shared!.database)
    await expectNotFound(
      useCases.ask({
        context: other.context,
        correlationId: 'correlation-off',
        question: { kind: 'text', text: SECRET },
      }),
    )
    await expectNotFound(useCases.listMine({ context: other.context }))
    expect(await rowsOf(other.companyId)).toEqual([])
  })

  testWithPostgres('o texto da pergunta não aparece em nenhum log capturado (CA09)', () => {
    const captured = JSON.stringify(logs).toLowerCase()
    expect(logs.length).toBeGreaterThan(0)
    for (const secret of [
      'zeferino',
      'frete',
      'motorista',
      'cnpj da',
      'sabado',
      'feriado',
      'endereco',
    ]) {
      expect(captured).not.toContain(secret)
    }
  })
})
