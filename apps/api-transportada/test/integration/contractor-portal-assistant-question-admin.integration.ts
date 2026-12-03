/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.4 — a fila de perguntas do portal do lado da equipe contra Postgres: toda consulta e escrita fica na
 * empresa do contexto (pergunta de outra empresa não lista, não responde e não entra em massa), responder é
 * condicional a `pending` (a segunda pessoa recebe "já tratada"), e a auditoria leva ator e alvo, nunca o texto.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { and, eq } from 'drizzle-orm'

import { DrizzleContractorAssistantQuestionAdminRepository } from '../../src/contractor-portal/infrastructure/drizzle-contractor-assistant-question-admin.repository.js'
import { contractorAssistantQuestions } from '../../src/database/contractor-assistant-question.schema.js'
import { auditLogs } from '../../src/database/fiscal-operation.schema.js'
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

const NOTES: readonly WorldNote[] = [
  {
    city: 'Campinas',
    issuedAt: '2026-11-20T10:00:00Z',
    recipientName: 'Mercado Aurora',
    recipientTax: '11111111000191',
  },
]
const NOW = new Date('2026-12-03T12:00:00.000Z')
const SECRET_QUESTION = 'Qual o frete do Zeferino Quixadá?'
const SECRET_ANSWER = 'Resposta confidencial do Zeferino'

let shared: SharedWorldDatabase | undefined
let own: PortalWorld
let other: PortalWorld
let repository: DrizzleContractorAssistantQuestionAdminRepository
const ids = {
  foreign: crypto.randomUUID(),
  groupA: crypto.randomUUID(),
  groupB: crypto.randomUUID(),
  solo: crypto.randomUUID(),
}

function params(world: PortalWorld) {
  return {
    actorUserId: world.context.userId,
    companyId: world.companyId,
    correlationId: 'corr',
    now: NOW,
  }
}

function seedRow(world: PortalWorld, id: string, text: string, signature: string, minutes: number) {
  return {
    askedByUserId: world.context.userId,
    companyId: world.companyId,
    contractorId: world.scope.contractorIds[0] ?? null,
    createdAt: new Date(NOW.getTime() - minutes * 60_000),
    id,
    membershipId: world.context.membershipId,
    normalizedText: text.toLowerCase(),
    signature,
    text,
    tokens: text.toLowerCase().split(' '),
  }
}

const filterOf = (world: PortalWorld, extra: Record<string, unknown> = {}) => ({
  companyId: world.companyId,
  from: undefined,
  search: undefined,
  status: undefined,
  until: undefined,
  ...extra,
})

describe('fila de perguntas do portal na equipe contra Postgres (spec 354 T4.4)', () => {
  beforeAll(async () => {
    if (databaseUrl === undefined) return
    shared = await openSharedWorldDatabase(databaseUrl, 'transportada_portal_question_admin')
    own = await seedPortalWorld(shared.database, NOTES)
    other = await seedPortalWorld(shared.database, NOTES)
    repository = new DrizzleContractorAssistantQuestionAdminRepository(shared.database.db)
    await shared.database.db
      .insert(contractorAssistantQuestions)
      .values([
        seedRow(own, ids.groupA, SECRET_QUESTION, 'frete zeferino', 30),
        seedRow(own, ids.groupB, 'frete do zeferino quixada?', 'frete zeferino', 20),
        seedRow(own, ids.solo, 'Onde está a nota da Ana?', 'nota ana', 10),
        seedRow(other, ids.foreign, 'Pergunta de outra empresa Zeferino', 'frete zeferino', 5),
      ])
  })

  afterAll(async () => {
    await shared?.close()
  })

  testWithPostgres(
    'lista só a empresa do contexto, com total, busca e filtro de status',
    async () => {
      const page = await repository.listPage({ ...filterOf(own), page: 1, perPage: 10 })
      expect(page.total).toBe(3)
      expect(page.rows.map((row) => row.id)).toEqual([ids.solo, ids.groupB, ids.groupA])
      expect(page.rows.map((row) => row.id)).not.toContain(ids.foreign)
      const searched = await repository.listPage({
        ...filterOf(own, { search: 'zeferino' }),
        page: 1,
        perPage: 10,
      })
      expect(searched.total).toBe(2)
      const paged = await repository.listPage({ ...filterOf(own), page: 2, perPage: 2 })
      expect(paged.rows).toHaveLength(1)
      expect(paged.total).toBe(3)
      const none = await repository.listPage({
        ...filterOf(own, { status: 'answered' }),
        page: 1,
        perPage: 10,
      })
      expect(none.total).toBe(0)
    },
  )

  testWithPostgres('agrupa por assinatura sem juntar empresas', async () => {
    const grouped = await repository.listGrouped({ ...filterOf(own), page: 1, perPage: 10 })
    expect(grouped.total).toBe(2)
    const group = grouped.groups.find((item) => item.signature === 'frete zeferino')
    expect(group?.count).toBe(2)
    expect([...(group?.pendingQuestionIds ?? [])].sort()).toEqual([ids.groupA, ids.groupB].sort())
    expect(JSON.stringify(grouped)).not.toContain('outra empresa')
  })

  testWithPostgres(
    'responder: a primeira pessoa vence, a segunda recebe já tratada, outra empresa não acha',
    async () => {
      const first = await repository.answer({
        ...params(own),
        answerText: SECRET_ANSWER,
        questionId: ids.solo,
      })
      expect(first).toMatchObject({ askedByUserId: own.context.userId, outcome: 'answered' })
      const second = await repository.answer({
        ...params(own),
        answerText: 'outra',
        questionId: ids.solo,
      })
      expect(second).toEqual({ outcome: 'already_handled' })
      const foreign = await repository.answer({
        ...params(own),
        answerText: 'x',
        questionId: ids.foreign,
      })
      expect(foreign).toEqual({ outcome: 'not_found' })
      const [stillPending] = await shared!.database.db
        .select({ status: contractorAssistantQuestions.status })
        .from(contractorAssistantQuestions)
        .where(eq(contractorAssistantQuestions.id, ids.foreign))
      expect(stillPending?.status).toBe('pending')
    },
  )

  testWithPostgres(
    'em massa: resumo por item e a pergunta de outra empresa nunca é tocada',
    async () => {
      const result = await repository.dismissMany({
        ...params(own),
        ids: [ids.groupA, ids.solo, ids.foreign, crypto.randomUUID()],
      })
      expect(result.map((item) => item.outcome)).toEqual([
        'done',
        'already_handled',
        'not_found',
        'not_found',
      ])
      const automated = await repository.markAutomatedMany({
        ...params(own),
        ids: [ids.groupB],
        note: 'Já responde',
      })
      expect(automated).toEqual([{ id: ids.groupB, outcome: 'done' }])
      const [foreign] = await shared!.database.db
        .select({
          handledAt: contractorAssistantQuestions.handledAt,
          status: contractorAssistantQuestions.status,
        })
        .from(contractorAssistantQuestions)
        .where(eq(contractorAssistantQuestions.id, ids.foreign))
      expect(foreign).toEqual({ handledAt: null, status: 'pending' })
    },
  )

  testWithPostgres(
    'a auditoria leva ator e alvo, nunca o texto da pergunta nem o da resposta',
    async () => {
      const rows = await shared!.database.db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.companyId, own.companyId),
            eq(auditLogs.entityType, 'contractor_assistant_question'),
          ),
        )
      expect(rows.map((row) => row.action).sort()).toEqual([
        'contractor.assistant-question.answer',
        'contractor.assistant-question.automate',
        'contractor.assistant-question.dismiss',
      ])
      expect(rows.every((row) => row.actorUserId === own.context.userId)).toBe(true)
      const serialized = JSON.stringify(rows)
      expect(serialized).not.toContain('Zeferino')
      expect(serialized).not.toContain('Já responde')
      const otherAudit = await shared!.database.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.companyId, other.companyId))
      expect(
        otherAudit.filter((row) => row.entityType === 'contractor_assistant_question'),
      ).toEqual([])
    },
  )
})
