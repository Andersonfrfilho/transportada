/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.3: as rotas do assistente do portal. Corpo fechado, 30 perguntas por 5 min por usuário (429 com
 * `Retry-After`), recurso desligado é 404 sem consulta, empresa/usuário só do contexto, pergunta sem resposta vai à fila
 * (texto vazio não) e o texto da pergunta não aparece em nenhum log capturado (CA09).
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import type { ContractorPortalStoredSettings } from '../../src/companies/application/contractor-portal-settings.port.js'
import { createAskContractorAssistantUseCase } from '../../src/contractor-portal/application/ask-contractor-assistant.use-case.js'
import type {
  ContractorAssistantQuestionPort,
  ContractorAssistantQuestionView,
  RecordContractorAssistantQuestionParams,
} from '../../src/contractor-portal/application/assistant/contractor-assistant-question.types.js'
import type { ContractorAssistantResponderPort } from '../../src/contractor-portal/application/assistant/contractor-assistant.types.js'
import { createAskContractorAssistant } from '../../src/contractor-portal/application/assistant/contractor-assistant.service.js'
import {
  createListMyContractorAssistantQuestionsUseCase,
  createMarkContractorAssistantAnswerReadUseCase,
} from '../../src/contractor-portal/application/ask-contractor-assistant.use-case.js'
import type { AssistantQuery } from '../../src/contractor-portal/domain/assistant/assistant.types.js'
import type { ContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import { createContractorAssistantRoutes } from '../../src/contractor-portal/presentation/contractor-assistant.routes.js'
import { HealthService } from '../../src/health/health.service.js'
import type { ConsumeRateLimitWindowParams } from '../../src/http/rate-limit-window.port.js'
import type { RateLimitOutcome } from '../../src/http/rate-limiter.service.js'
import { createRequestHandler } from '../../src/http/request-handler.service.js'
import { createRouter } from '../../src/http/router.service.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import type { AuthenticatedIdentity } from '../../src/identity/domain/authenticated-identity.js'
import type {
  AuthenticatedContext,
  CompanyContext,
} from '../../src/identity/domain/tenant-context.js'
import { stubCompanyFiscalEnvironment } from '../fixtures/company-fiscal-environment.fixture.js'
import { appliedMigrations } from '../fixtures/health.fixture.js'
import { stubUserPictureExistence } from '../fixtures/user-picture-existence.fixture.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000002'
const USER_ID = '00000000-0000-4000-8000-000000000001'
const MEMBERSHIP_ID = '00000000-0000-4000-8000-000000000003'
const QUESTION_ID = '00000000-0000-4000-8000-000000000b01'
const NEW_ID = '00000000-0000-4000-8000-000000000b02'
const ORIGIN = 'http://127.0.0.1:53100'
const PATH = '/client/me/assistant/questions'
const NOW = new Date('2026-12-02T12:00:00.000Z')

const OWN_SCOPE: ContractorScope = { contractorIds: ['contractor-own'], taxIds: ['30290856000160'] }
const ALL_SCOPE: ContractorScope = {
  contractorIds: ['contractor-own', 'contractor-other'],
  taxIds: ['30290856000160', '12345678000190'],
}

/** Frases que só o cliente escreveu: nenhuma delas pode aparecer em log (CA09). */
const SECRET_QUESTION = 'Qual o valor do FRETE da carga do Zeferino Quixadá?'
const SECRET_NORMALIZED = 'zeferino quixada'
const SECRET_ANSWERED = 'cadê a nota 1234 do Zeferino'
const SECRET_TOO_LONG = `Zeferino ${'x'.repeat(320)}`

const VIEW: ContractorAssistantQuestionView = {
  answer: 'Chega amanhã.',
  answerReadAt: null,
  answeredAt: '2026-12-02T13:00:00.000Z',
  askedAt: '2026-12-02T12:00:00.000Z',
  id: QUESTION_ID,
  status: 'answered',
  text: 'quando chega',
}

function settings(assistantEnabled: boolean, calls: string[]) {
  return {
    find: async ({ companyId }: { readonly companyId: string }) => {
      calls.push(`settings:${companyId}`)
      return {
        assistantEnabled,
        coverageCitiesEnabled: false,
        inactiveRecipientDays: 30,
        recommendationsEnabled: false,
        updatedAt: null,
      } satisfies ContractorPortalStoredSettings
    },
  }
}

function buildContext(): AuthenticatedContext<CompanyContext> {
  return {
    identity: {
      companyIdClaim: COMPANY_ID,
      externalIdentityId: crypto.randomUUID(),
      issuer: 'https://issuer.test',
      platformAdmin: false,
      serviceAccount: false,
      subject: 'contractor-assistant-http',
      userId: USER_ID,
    } satisfies AuthenticatedIdentity,
    scope: {
      companyId: COMPANY_ID,
      kind: 'company',
      membershipId: MEMBERSHIP_ID,
      permissions: new Set(['deliveries.track']),
      roles: ['contractor'],
      userId: USER_ID,
    },
  } as AuthenticatedContext<CompanyContext>
}

function createFixture(
  options: {
    readonly assistantEnabled?: boolean
    readonly failRecording?: boolean
    readonly rateLimit?: RateLimitOutcome
    readonly recordCreated?: boolean
    readonly scope?: ContractorScope
  } = {},
) {
  const calls: string[] = []
  const recorded: RecordContractorAssistantQuestionParams[] = []
  const markReads: Record<string, unknown>[] = []
  const listed: Record<string, unknown>[] = []
  const answeredQueries: AssistantQuery[] = []
  const windows: ConsumeRateLimitWindowParams[] = []
  const logs: unknown[] = []
  const logger = {
    error: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    info: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    warn: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
  }
  const settingsPort = settings(options.assistantEnabled ?? true, calls)
  const responder: ContractorAssistantResponderPort = {
    answer: async ({ query }) => {
      answeredQueries.push(query)
      return { cards: [{ type: 'note_not_found' }], intent: query.intent, suggestions: ['help'] }
    },
  }
  const questions: ContractorAssistantQuestionPort = {
    listOwn: async (input) => {
      listed.push({ ...input })
      return [VIEW]
    },
    markAnswerRead: async (input) => {
      markReads.push({ ...input })
      return input.questionId === QUESTION_ID
    },
    recordUnanswered: async (input) => {
      if (options.failRecording === true) throw new Error('database is down')
      recorded.push(input)
      return { created: options.recordCreated ?? true, questionId: QUESTION_ID }
    },
  }
  const portal = {
    resolveScope: async () => {
      calls.push('resolveScope')
      return options.scope ?? OWN_SCOPE
    },
  }
  const context = buildContext()
  const router = createRouter({
    authentication: { authenticate: async () => context.identity },
    authorization: new AuthorizationService(),
    companyFiscalEnvironment: stubCompanyFiscalEnvironment(),
    healthService: new HealthService({
      database: { async close() {}, healthCheck: async () => ({ healthy: true }) },
      identityReadiness: { checkReadiness: async () => true },
      migrationStatus: appliedMigrations(),
    }),
    rateLimitWindows: {
      consume: async (input) => {
        windows.push(input)
        return options.rateLimit ?? { allowed: true }
      },
    },
    routes: createContractorAssistantRoutes({
      ask: createAskContractorAssistantUseCase({
        ask: createAskContractorAssistant({
          cities: { listScopeCities: async () => [] },
          clock: () => NOW,
          responder,
        }),
        clock: () => NOW,
        logger,
        newId: () => NEW_ID,
        portal,
        questions,
        responder,
        settings: settingsPort,
      }),
      listMine: createListMyContractorAssistantQuestionsUseCase({
        portal,
        questions,
        settings: settingsPort,
      }),
      markRead: createMarkContractorAssistantAnswerReadUseCase({
        clock: () => NOW,
        portal,
        questions,
        settings: settingsPort,
      }),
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
  return { answeredQueries, call, calls, listed, logs, markReads, recorded, windows }
}

type DataBody = { readonly data: Record<string, unknown> }

describe('assistente do portal: corpo fechado (spec 354 T4.3)', () => {
  test.each([
    ['campo de recorte junto do texto', { taxId: '12345678000190', text: 'cadê a nota 1' }],
    ['empresa no corpo', { companyId: COMPANY_ID, text: 'cadê a nota 1' }],
    ['texto e sugestão juntos', { suggestionId: 'late', text: 'cadê a nota 1' }],
    ['sugestão fora da lista', { suggestionId: 'invoices' }],
    ['texto acima de 300', { text: 'a'.repeat(301) }],
    ['texto só de espaços', { text: '   ' }],
    ['corpo vazio', {}],
  ])('%s → 400, sem consultar nada', async (_label, body) => {
    const fixture = createFixture()
    const response = await fixture.call('POST', PATH, body)
    expect(response.status).toBe(400)
    expect(fixture.calls).toEqual([])
    expect(fixture.recorded).toEqual([])
  })

  test('respondida: só intent, cartões, sugestões e o resultado, sem cache', async () => {
    const fixture = createFixture()
    const response = await fixture.call('POST', PATH, { text: 'cadê a nota 1234' })
    const body = (await response.json()) as DataBody
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(Object.keys(body.data).sort()).toEqual(['cards', 'intent', 'outcome', 'suggestions'])
    expect(body.data).toMatchObject({ intent: 'note_status', outcome: 'answered' })
    expect(fixture.recorded).toEqual([])
  })

  test('sem resposta: só o resultado, o id da pergunta e as sugestões', async () => {
    const fixture = createFixture()
    const response = await fixture.call('POST', PATH, { text: 'Qual o valor do FRETE?' })
    const body = (await response.json()) as DataBody
    expect(response.status).toBe(200)
    expect(Object.keys(body.data).sort()).toEqual(['outcome', 'questionId', 'suggestions'])
    expect(body.data).toMatchObject({ outcome: 'unanswered', questionId: QUESTION_ID })
  })

  test('minhas perguntas: campos fechados, sem texto normalizado, assinatura, nota da equipe nem recorte', async () => {
    const fixture = createFixture()
    const response = await fixture.call('GET', PATH)
    const body = (await response.json()) as { readonly data: readonly Record<string, unknown>[] }
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(body.data.map((row) => Object.keys(row).sort())).toEqual([
      ['answer', 'answerReadAt', 'answeredAt', 'askedAt', 'id', 'status', 'text'],
    ])
  })

  test('a rota não lê recorte, documento nem empresa do pedido', () => {
    const source = readFileSync(
      new URL(
        '../../src/contractor-portal/presentation/contractor-assistant.routes.ts',
        import.meta.url,
      ),
      'utf8',
    )
    for (const forbidden of ['taxId', 'contractorId', 'companyId', 'membershipId', 'userId']) {
      expect(source).not.toContain(forbidden)
    }
  })
})

describe('assistente do portal: limite de taxa (A9)', () => {
  test('30 por 5 min por empresa e usuário, no Postgres', async () => {
    const fixture = createFixture()
    await fixture.call('POST', PATH, { text: 'cadê a nota 1234' })
    expect(fixture.windows).toEqual([
      {
        maxRequests: 30,
        scope: 'contractor-assistant',
        subjectKey: `${COMPANY_ID}:${USER_ID}`,
        windowSeconds: 300,
      },
    ])
  })

  test('acima do limite: 429 com Retry-After, sem consultar nem gravar', async () => {
    const fixture = createFixture({ rateLimit: { allowed: false, retryAfterSeconds: 42 } })
    const response = await fixture.call('POST', PATH, { text: 'Qual o valor do FRETE?' })
    const body = (await response.json()) as { readonly error: { readonly code: string } }
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('42')
    expect(body.error.code).toBe('TOO_MANY_REQUESTS')
    expect(fixture.calls).toEqual([])
    expect(fixture.recorded).toEqual([])
  })
})

describe('assistente do portal: recurso desligado é 404 (guarda de recurso)', () => {
  test.each([
    ['perguntar', 'POST', PATH, { text: 'Qual o valor do FRETE?' }],
    ['sugestão', 'POST', PATH, { suggestionId: 'late' }],
    ['minhas perguntas', 'GET', PATH, undefined],
    ['marcar lida', 'POST', `${PATH}/${QUESTION_ID}/read`, undefined],
  ])('%s → 404 sem recorte, sem fila e sem resposta', async (_label, method, path, body) => {
    const fixture = createFixture({ assistantEnabled: false })
    const response = await fixture.call(method, path, body)
    const payload = (await response.json()) as { readonly error: { readonly code: string } }
    expect(response.status).toBe(404)
    expect(payload.error.code).toBe('NOT_FOUND')
    expect(fixture.calls).toEqual([`settings:${COMPANY_ID}`])
    expect(fixture.recorded).toEqual([])
    expect(fixture.listed).toEqual([])
    expect(fixture.markReads).toEqual([])
    expect(fixture.answeredQueries).toEqual([])
  })
})

describe('assistente do portal: tenant e dono da pergunta', () => {
  test('a fila grava empresa, usuário e membership do contexto e o contratante único do recorte', async () => {
    const fixture = createFixture()
    await fixture.call('POST', PATH, { text: 'Qual o valor do FRETE?' })
    expect(fixture.recorded).toHaveLength(1)
    expect(fixture.recorded[0]).toMatchObject({
      companyId: COMPANY_ID,
      contractorId: 'contractor-own',
      membershipId: MEMBERSHIP_ID,
      newId: NEW_ID,
      now: NOW,
      text: 'Qual o valor do FRETE?',
      userId: USER_ID,
    })
    expect(fixture.recorded[0]?.draft).toMatchObject({
      normalizedText: 'qual o valor do frete',
      reason: 'blocked_topic',
    })
  })

  test('admin sem vínculo (recorte de vários contratantes) grava contratante nulo', async () => {
    const fixture = createFixture({ scope: ALL_SCOPE })
    await fixture.call('POST', PATH, { text: 'Qual o valor do FRETE?' })
    expect(fixture.recorded[0]?.contractorId).toBeNull()
  })

  test('minhas perguntas e marcar lida usam empresa e usuário do contexto e o recorte atual do vínculo', async () => {
    const fixture = createFixture()
    await fixture.call('GET', PATH)
    const own = await fixture.call('POST', `${PATH}/${QUESTION_ID}/read`)
    const alien = await fixture.call('POST', `${PATH}/${NEW_ID}/read`)
    expect(own.status).toBe(204)
    expect(alien.status).toBe(404)
    expect(fixture.listed).toEqual([
      { companyId: COMPANY_ID, contractorIds: ['contractor-own'], limit: 50, userId: USER_ID },
    ])
    expect(fixture.markReads).toEqual([
      {
        companyId: COMPANY_ID,
        contractorIds: ['contractor-own'],
        now: NOW,
        questionId: QUESTION_ID,
        userId: USER_ID,
      },
      {
        companyId: COMPANY_ID,
        contractorIds: ['contractor-own'],
        now: NOW,
        questionId: NEW_ID,
        userId: USER_ID,
      },
    ])
  })

  test('id que não é uuid → 404 sem consulta (igual à pergunta que não existe)', async () => {
    const fixture = createFixture()
    const response = await fixture.call('POST', `${PATH}/nao-e-uuid/read`)
    expect(response.status).toBe(404)
    expect(fixture.markReads).toEqual([])
  })
})

describe('assistente do portal: fila e sugestões (A1/A4)', () => {
  test('texto só de pontuação não vira pergunta na fila', async () => {
    const fixture = createFixture()
    const response = await fixture.call('POST', PATH, { text: '?!' })
    const body = (await response.json()) as DataBody
    expect(body.data).toMatchObject({ outcome: 'unanswered', questionId: null })
    expect(fixture.recorded).toEqual([])
  })

  test('sugestão responde pelo intent dela, sem passar pela fila', async () => {
    const fixture = createFixture()
    const response = await fixture.call('POST', PATH, { suggestionId: 'late' })
    const body = (await response.json()) as DataBody
    expect(body.data).toMatchObject({ intent: 'late', outcome: 'answered' })
    expect(fixture.answeredQueries).toEqual([{ city: null, intent: 'late' }])
    expect(fixture.recorded).toEqual([])
  })

  test('"o que chegou hoje" vai para a fila (decisão do dono)', async () => {
    const fixture = createFixture()
    const response = await fixture.call('POST', PATH, { text: 'o que chegou hoje' })
    const body = (await response.json()) as DataBody
    expect(body.data).toMatchObject({ outcome: 'unanswered', questionId: QUESTION_ID })
    expect(fixture.recorded).toHaveLength(1)
  })
})

describe('assistente do portal: o texto nunca vai para log (A8, CA09)', () => {
  test('nem respondida, nem na fila, nem repetida, nem recusada, nem com falha', async () => {
    const fixture = createFixture()
    const duplicate = createFixture({ recordCreated: false })
    const failing = createFixture({ failRecording: true })

    await fixture.call('POST', PATH, { text: SECRET_ANSWERED })
    await fixture.call('POST', PATH, { text: SECRET_QUESTION })
    await duplicate.call('POST', PATH, { text: SECRET_QUESTION })
    await fixture.call('POST', PATH, { taxId: '1', text: SECRET_QUESTION })
    await fixture.call('POST', PATH, { text: SECRET_TOO_LONG })
    const failed = await failing.call('POST', PATH, { text: SECRET_QUESTION })
    expect(failed.status).toBe(500)

    const captured = JSON.stringify([...fixture.logs, ...duplicate.logs, ...failing.logs])
    for (const secret of ['Zeferino', 'zeferino', 'Quixad', 'quixada', SECRET_NORMALIZED]) {
      expect(captured).not.toContain(secret)
    }
    expect(captured.toLowerCase()).not.toContain('frete')

    // O log existe e carrega o que a equipe precisa: id, intent, motivo e resultado.
    const assistantLogs = [...fixture.logs, ...duplicate.logs].filter(
      (entry) => (entry as { message: string }).message === 'contractor_assistant_question',
    )
    expect(assistantLogs.map((entry) => (entry as { metadata: unknown }).metadata)).toEqual([
      expect.objectContaining({ intent: 'note_status', outcome: 'answered' }),
      expect.objectContaining({
        deduplicated: false,
        outcome: 'unanswered',
        questionId: QUESTION_ID,
        reason: 'blocked_topic',
      }),
      expect.objectContaining({ deduplicated: true, questionId: QUESTION_ID }),
    ])
  })
})
