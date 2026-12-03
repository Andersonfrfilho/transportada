/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.4: a fila de perguntas do portal para a equipe. Só `portal-questions.answer` entra (403 sem ela),
 * corpo fechado, a empresa vem do contexto (nunca da query), 409 para pergunta já tratada, 404 igual para ausente e
 * alheia, resumo por item nas ações em massa, e o texto não vai para o log.
 */
import { describe, expect, test } from 'bun:test'

import {
  createAnswerContractorAssistantQuestionUseCase,
  createCloseContractorAssistantQuestionsUseCase,
  createListContractorAssistantQuestionsForCompanyUseCase,
  CONTRACTOR_ASSISTANT_QUESTION_EXPORT_LIMIT,
} from '../../src/contractor-portal/application/assistant/contractor-assistant-question-admin.use-case.js'
import type {
  ContractorAssistantQuestionAdminPort,
  ContractorAssistantQuestionAdminRow,
} from '../../src/contractor-portal/application/assistant/contractor-assistant-question-admin.types.js'
import { createContractorAssistantQuestionAdminRoutes } from '../../src/contractor-portal/presentation/contractor-assistant-question-admin.routes.js'
import { HealthService } from '../../src/health/health.service.js'
import { createRequestHandler } from '../../src/http/request-handler.service.js'
import { createRouter } from '../../src/http/router.service.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import type {
  AuthenticatedContext,
  CompanyContext,
} from '../../src/identity/domain/tenant-context.js'
import { stubCompanyFiscalEnvironment } from '../fixtures/company-fiscal-environment.fixture.js'
import { appliedMigrations } from '../fixtures/health.fixture.js'
import { stubUserPictureExistence } from '../fixtures/user-picture-existence.fixture.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000002'
const OTHER_COMPANY_ID = '00000000-0000-4000-8000-0000000000ff'
const USER_ID = '00000000-0000-4000-8000-000000000001'
const ASKER_ID = '00000000-0000-4000-8000-0000000000a1'
const ORIGIN = 'http://127.0.0.1:53100'
const BASE = '/contractor-portal/assistant-questions'
const NOW = new Date('2026-12-03T12:00:00.000Z')
const PENDING_ID = '00000000-0000-4000-8000-000000000b01'
const HANDLED_ID = '00000000-0000-4000-8000-000000000b02'
const FOREIGN_ID = '00000000-0000-4000-8000-000000000b03'
const SECRET_TEXT = 'cadê a carga do Zeferino Quixadá'
const SECRET_ANSWER = 'Segredo da resposta do Zeferino'

function row(id: string): ContractorAssistantQuestionAdminRow {
  return {
    answer: null,
    answeredAt: null,
    askedAt: NOW.toISOString(),
    askerName: 'Maria',
    automationNote: null,
    contractorName: 'Contratante',
    handledAt: null,
    id,
    status: 'pending',
    text: SECRET_TEXT,
  }
}

function createFixture(
  options: { readonly permissions?: readonly string[]; readonly rows?: number } = {},
) {
  const seen: Record<string, unknown>[] = []
  const notified: Record<string, unknown>[] = []
  const logs: unknown[] = []
  const logger = {
    error: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    info: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    warn: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
  }
  const bulk = (ids: readonly string[]) =>
    ids.map((id) => ({
      id,
      outcome:
        id === PENDING_ID
          ? ('done' as const)
          : id === HANDLED_ID
            ? ('already_handled' as const)
            : ('not_found' as const),
    }))
  const questions: ContractorAssistantQuestionAdminPort = {
    answer: async (params) => {
      seen.push({ ...params })
      if (params.questionId === PENDING_ID) {
        return { askedByUserId: ASKER_ID, outcome: 'answered', questionId: PENDING_ID }
      }
      return { outcome: params.questionId === HANDLED_ID ? 'already_handled' : 'not_found' }
    },
    dismissMany: async (params) => {
      seen.push({ ...params })
      return bulk(params.ids)
    },
    listAll: async (params) => {
      seen.push({ ...params })
      return Array.from({ length: options.rows ?? 2 }, (_, index) => row(`id-${index}`))
    },
    listGrouped: async (params) => {
      seen.push({ ...params })
      return {
        groups: [
          {
            count: 3,
            firstAskedAt: NOW.toISOString(),
            lastAskedAt: NOW.toISOString(),
            pendingCount: 2,
            pendingQuestionIds: [PENDING_ID],
            sampleText: SECRET_TEXT,
            signature: 'sig',
          },
        ],
        total: 1,
      }
    },
    listPage: async (params) => {
      seen.push({ ...params })
      return { rows: [row(PENDING_ID)], total: 1 }
    },
    markAutomatedMany: async (params) => {
      seen.push({ ...params })
      return bulk(params.ids)
    },
  }
  const context = {
    identity: {
      companyIdClaim: COMPANY_ID,
      externalIdentityId: crypto.randomUUID(),
      issuer: 'https://issuer.test',
      platformAdmin: false,
      serviceAccount: false,
      subject: 'question-admin',
      userId: USER_ID,
    },
    scope: {
      companyId: COMPANY_ID,
      kind: 'company',
      membershipId: '00000000-0000-4000-8000-000000000003',
      permissions: new Set(options.permissions ?? ['portal-questions.answer']),
      roles: ['company-admin'],
      userId: USER_ID,
    },
  } as AuthenticatedContext<CompanyContext>
  const router = createRouter({
    authentication: { authenticate: async () => context.identity },
    authorization: new AuthorizationService(),
    companyFiscalEnvironment: stubCompanyFiscalEnvironment(),
    healthService: new HealthService({
      database: { async close() {}, healthCheck: async () => ({ healthy: true }) },
      identityReadiness: { checkReadiness: async () => true },
      migrationStatus: appliedMigrations(),
    }),
    routes: createContractorAssistantQuestionAdminRoutes({
      answer: createAnswerContractorAssistantQuestionUseCase({
        clock: () => NOW,
        notifyAnswered: async (input) => {
          notified.push({ ...input })
        },
        questions,
      }),
      close: createCloseContractorAssistantQuestionsUseCase({ clock: () => NOW, questions }),
      list: createListContractorAssistantQuestionsForCompanyUseCase({ questions }),
    }),
    tenantContext: { resolveCompany: async () => context },
    userPictureExistence: stubUserPictureExistence(),
  })
  const handle = createRequestHandler({
    createCorrelationId: () => crypto.randomUUID(),
    frontendOrigins: [ORIGIN],
    logger,
    requestTimeoutSeconds: 30,
    router,
  })
  function call(method: string, path: string, body?: unknown): Promise<Response> {
    return handle(
      new Request(`${ORIGIN}${path}`, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: {
          authorization: 'Bearer x',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        method,
      }),
      { timeout() {} },
    )
  }
  return { call, logs, notified, seen }
}

describe('fila de perguntas do portal na equipe: permissão (spec 354 T4.4)', () => {
  test.each([
    ['GET', BASE, undefined],
    ['GET', `${BASE}/export`, undefined],
    ['POST', `${BASE}/${PENDING_ID}/answer`, { answer: 'oi' }],
    ['POST', `${BASE}/automations`, { ids: [PENDING_ID], note: 'n' }],
    ['POST', `${BASE}/dismissals`, { ids: [PENDING_ID] }],
  ] as const)(
    '%s %s sem portal-questions.answer é 403 e não toca no banco',
    async (method, path, body) => {
      const fixture = createFixture({ permissions: ['settings.manage', 'deliveries.track'] })
      const response = await fixture.call(method, path, body)
      expect(response.status).toBe(403)
      expect(fixture.seen).toEqual([])
    },
  )
})

describe('fila de perguntas do portal na equipe: leitura', () => {
  test('a empresa vem do contexto e a query não aceita empresa nem chave desconhecida', async () => {
    const fixture = createFixture()
    expect((await fixture.call('GET', BASE)).status).toBe(200)
    expect(fixture.seen[0]?.companyId).toBe(COMPANY_ID)
    for (const query of [
      `companyId=${OTHER_COMPANY_ID}`,
      'status=bogus',
      'perPage=101',
      'page=0',
      'grouped=sim',
      'from=2026-02-31x',
    ]) {
      const response = await fixture.call('GET', `${BASE}?${query}`)
      expect(response.status).toBe(400)
    }
    expect(fixture.seen).toHaveLength(1)
  })

  test('lista com paginação e total; agrupada devolve grupos com os pendentes', async () => {
    const fixture = createFixture()
    const flat = (await (
      await fixture.call('GET', `${BASE}?page=2&perPage=10&status=pending&search=zef`)
    ).json()) as {
      data: unknown[]
      pagination: Record<string, number>
    }
    expect(flat.pagination).toEqual({ page: 2, perPage: 10, total: 1 })
    expect(fixture.seen[0]).toMatchObject({
      page: 2,
      perPage: 10,
      search: 'zef',
      status: 'pending',
    })
    const grouped = (await (await fixture.call('GET', `${BASE}?grouped=true`)).json()) as {
      data: { pendingQuestionIds: string[] }[]
    }
    expect(grouped.data[0]?.pendingQuestionIds).toEqual([PENDING_ID])
  })

  test('exportar traz todos do filtro e avisa quando o teto cortou', async () => {
    const small = createFixture()
    const body = (await (await small.call('GET', `${BASE}/export?status=pending`)).json()) as {
      data: unknown[]
      truncated: boolean
    }
    expect(body).toMatchObject({ truncated: false })
    expect(body.data).toHaveLength(2)
    const capped = createFixture({ rows: CONTRACTOR_ASSISTANT_QUESTION_EXPORT_LIMIT + 1 })
    const cut = (await (await capped.call('GET', `${BASE}/export`)).json()) as {
      data: unknown[]
      truncated: boolean
    }
    expect(cut.truncated).toBe(true)
    expect(cut.data).toHaveLength(CONTRACTOR_ASSISTANT_QUESTION_EXPORT_LIMIT)
  })
})

describe('fila de perguntas do portal na equipe: responder e tratar em massa', () => {
  test('responder: 204, ator e empresa do contexto, aviso ao autor sem o corpo da resposta', async () => {
    const fixture = createFixture()
    const response = await fixture.call('POST', `${BASE}/${PENDING_ID}/answer`, {
      answer: SECRET_ANSWER,
    })
    expect(response.status).toBe(204)
    expect(fixture.seen[0]).toMatchObject({ actorUserId: USER_ID, companyId: COMPANY_ID })
    expect(fixture.notified).toEqual([
      { companyId: COMPANY_ID, questionId: PENDING_ID, userId: ASKER_ID },
    ])
    expect(JSON.stringify(fixture.notified)).not.toContain(SECRET_ANSWER)
  })

  test('já tratada é 409 PORTAL_QUESTION_ALREADY_HANDLED sem aviso; ausente ou alheia é 404 igual', async () => {
    const fixture = createFixture()
    const handled = await fixture.call('POST', `${BASE}/${HANDLED_ID}/answer`, { answer: 'x' })
    expect(handled.status).toBe(409)
    expect(((await handled.json()) as { error: { code: string } }).error.code).toBe(
      'PORTAL_QUESTION_ALREADY_HANDLED',
    )
    const foreign = await fixture.call('POST', `${BASE}/${FOREIGN_ID}/answer`, { answer: 'x' })
    expect(foreign.status).toBe(404)
    expect(fixture.notified).toEqual([])
  })

  test.each([
    [{}],
    [{ answer: '' }],
    [{ answer: 'x'.repeat(2001) }],
    [{ answer: 'ok', companyId: OTHER_COMPANY_ID }],
  ])('corpo de resposta inválido %# é 400', async (body) => {
    const fixture = createFixture()
    expect((await fixture.call('POST', `${BASE}/${PENDING_ID}/answer`, body)).status).toBe(400)
    expect(fixture.seen).toEqual([])
  })

  test('em massa: resumo por item (feito, já tratada, não encontrada) e ids repetidos contam uma vez', async () => {
    const fixture = createFixture()
    const response = await fixture.call('POST', `${BASE}/dismissals`, {
      ids: [PENDING_ID, PENDING_ID, HANDLED_ID, FOREIGN_ID],
    })
    expect(response.status).toBe(200)
    expect(((await response.json()) as { data: unknown[] }).data).toEqual([
      { id: PENDING_ID, outcome: 'done' },
      { id: HANDLED_ID, outcome: 'already_handled' },
      { id: FOREIGN_ID, outcome: 'not_found' },
    ])
    const automated = await fixture.call('POST', `${BASE}/automations`, {
      ids: [PENDING_ID],
      note: 'Já existe no assistente',
    })
    expect(automated.status).toBe(200)
    expect(fixture.seen[1]).toMatchObject({
      companyId: COMPANY_ID,
      note: 'Já existe no assistente',
    })
  })

  test.each([
    [`${BASE}/dismissals`, { ids: [] }],
    [`${BASE}/dismissals`, { ids: ['nao-uuid'] }],
    [`${BASE}/dismissals`, { ids: Array.from({ length: 101 }, () => crypto.randomUUID()) }],
    [`${BASE}/dismissals`, { ids: [PENDING_ID], companyId: OTHER_COMPANY_ID }],
    [`${BASE}/automations`, { ids: [PENDING_ID] }],
  ])('corpo em massa inválido %# é 400', async (path, body) => {
    const fixture = createFixture()
    expect((await fixture.call('POST', path, body)).status).toBe(400)
    expect(fixture.seen).toEqual([])
  })

  test('nenhum log carrega o texto da pergunta nem o da resposta', async () => {
    const fixture = createFixture()
    await fixture.call('GET', BASE)
    await fixture.call('POST', `${BASE}/${PENDING_ID}/answer`, { answer: SECRET_ANSWER })
    await fixture.call('POST', `${BASE}/${HANDLED_ID}/answer`, { answer: SECRET_ANSWER })
    const serialized = JSON.stringify(fixture.logs)
    expect(serialized).not.toContain('Zeferino')
  })
})
