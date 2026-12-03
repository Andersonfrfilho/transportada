/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Comprovantes de entrega no portal: lista fechada, imagem pela posição e PDF do período. Nenhuma
 * rota recebe id interno, e "não é sua" e "não existe" respondem o mesmo 404.
 */
import { describe, expect, test } from 'bun:test'

import type {
  ContractorProofImageSize,
  ContractorProofSummary,
} from '../../src/contractor-portal/application/contractor-delivery-proof.types.js'
import type { ContractorDeliveryPeriod } from '../../src/contractor-portal/domain/contractor-delivery-period.policy.js'
import { ContractorDeliveryNotFoundError } from '../../src/contractor-portal/domain/contractor-portal.error.js'
import { createContractorDeliveryProofRoutes } from '../../src/contractor-portal/presentation/contractor-delivery-proof.routes.js'
import { HealthService } from '../../src/health/health.service.js'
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
const ORIGIN = 'http://127.0.0.1:53100'
const ACCESS_KEY = `3526${'1'.repeat(40)}`
const OTHER_ACCESS_KEY = `3526${'2'.repeat(40)}`

const PROOFS: readonly ContractorProofSummary[] = [
  { createdAt: '2026-12-01T12:00:00.000Z', hasThumbnail: true, kind: 'photo', position: 1 },
  { createdAt: '2026-12-01T12:01:00.000Z', hasThumbnail: false, kind: 'signature', position: 2 },
]

function buildContext(permissions: readonly string[]): AuthenticatedContext<CompanyContext> {
  return {
    identity: {
      companyIdClaim: COMPANY_ID,
      externalIdentityId: crypto.randomUUID(),
      issuer: 'https://issuer.test',
      platformAdmin: false,
      serviceAccount: false,
      subject: 'contractor-proof-http',
      userId: USER_ID,
    } satisfies AuthenticatedIdentity,
    scope: {
      companyId: COMPANY_ID,
      kind: 'company',
      membershipId: crypto.randomUUID(),
      permissions: new Set(permissions),
      roles: ['contractor'],
      userId: USER_ID,
    },
  } as AuthenticatedContext<CompanyContext>
}

function createFixture(permissions: readonly string[] = ['deliveries.track']) {
  const imageCalls: {
    accessKey: string
    position: number
    size: ContractorProofImageSize
  }[] = []
  const pdfCalls: ContractorDeliveryPeriod[] = []
  const context = buildContext(permissions)
  const router = createRouter({
    authentication: { authenticate: async () => context.identity },
    authorization: new AuthorizationService(),
    companyFiscalEnvironment: stubCompanyFiscalEnvironment(),
    healthService: new HealthService({
      database: { async close() {}, healthCheck: async () => ({ healthy: true }) },
      identityReadiness: { checkReadiness: async () => true },
      migrationStatus: appliedMigrations(),
    }),
    rateLimitWindows: { consume: async () => ({ allowed: true }) },
    routes: createContractorDeliveryProofRoutes({
      exportProofPdf: async (input) => {
        pdfCalls.push(input.period)
        return {
          filename: 'comprovantes-20261203.pdf',
          stream: new Response('%PDF-1.7').body as ReadableStream<Uint8Array>,
        }
      },
      listProofs: async (input) => {
        if (input.accessKey !== ACCESS_KEY) throw new ContractorDeliveryNotFoundError()
        return PROOFS
      },
      readProofImage: async (input) => {
        imageCalls.push({
          accessKey: input.accessKey,
          position: input.position,
          size: input.size,
        })
        if (input.accessKey !== ACCESS_KEY || input.position > PROOFS.length) {
          throw new ContractorDeliveryNotFoundError()
        }
        return {
          mimeType: 'image/jpeg',
          stream: new Response(new Uint8Array([0xff, 0xd8, 0xff]))
            .body as ReadableStream<Uint8Array>,
        }
      },
    }),
    tenantContext: { resolveCompany: async () => context },
    userPictureExistence: stubUserPictureExistence(),
  })
  const handle = createRequestHandler({
    createCorrelationId: () => crypto.randomUUID(),
    frontendOrigins: [ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 30,
    router,
  })
  return {
    get: (path: string) =>
      handle(new Request(`${ORIGIN}${path}`, { headers: { authorization: 'Bearer x' } }), {
        timeout() {},
      }),
    imageCalls,
    pdfCalls,
  }
}

describe('comprovantes de entrega no portal do contratante', () => {
  test('a lista é fechada: posição, tipo, hora e se há miniatura — nada de quem recebeu', async () => {
    const fixture = createFixture()

    const response = await fixture.get(`/client/me/deliveries/${ACCESS_KEY}/proofs`)

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const body = (await response.json()) as { data: readonly Record<string, unknown>[] }
    expect(body.data).toHaveLength(2)
    for (const proof of body.data) {
      expect(Object.keys(proof).sort()).toEqual(['createdAt', 'hasThumbnail', 'kind', 'position'])
    }
  })

  test('chave fora do recorte e chave inexistente respondem o mesmo 404', async () => {
    const fixture = createFixture()

    const list = await fixture.get(`/client/me/deliveries/${OTHER_ACCESS_KEY}/proofs`)
    const image = await fixture.get(`/client/me/deliveries/${OTHER_ACCESS_KEY}/proofs/1`)
    const missingPosition = await fixture.get(`/client/me/deliveries/${ACCESS_KEY}/proofs/9`)

    expect(list.status).toBe(404)
    expect(image.status).toBe(404)
    expect(missingPosition.status).toBe(404)
    const codes = await Promise.all(
      [list, image, missingPosition].map(async (response) => {
        const body = (await response.json()) as { error: { code: string } }
        return body.error.code
      }),
    )
    expect(new Set(codes)).toEqual(new Set(['CONTRACTOR_DELIVERY_NOT_FOUND']))
  })

  test('a imagem sai com o tipo gravado, sem cache e com nosniff', async () => {
    const fixture = createFixture()

    const response = await fixture.get(
      `/client/me/deliveries/${ACCESS_KEY.toLowerCase()}/proofs/1?size=thumbnail`,
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/jpeg')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(fixture.imageCalls).toEqual([{ accessKey: ACCESS_KEY, position: 1, size: 'thumbnail' }])
  })

  test('posição, tamanho e chave inválidos são 400 antes do caso de uso', async () => {
    const fixture = createFixture()

    const paths = [
      `/client/me/deliveries/${ACCESS_KEY}/proofs/0`,
      `/client/me/deliveries/${ACCESS_KEY}/proofs/abc`,
      `/client/me/deliveries/${ACCESS_KEY}/proofs/00000000-0000-4000-8000-000000000001`,
      `/client/me/deliveries/${ACCESS_KEY}/proofs/1?size=original`,
      '/client/me/deliveries/123/proofs',
    ]
    for (const path of paths) {
      expect((await fixture.get(path)).status).toBe(400)
    }
    expect(fixture.imageCalls).toEqual([])
  })

  test('o PDF do período sai como anexo, sem cache, com o período do resumo', async () => {
    const fixture = createFixture()

    const response = await fixture.get(
      '/client/me/delivery-proofs-pdf?from=2026-11-01&to=2026-11-30',
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/pdf')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="comprovantes-20261203.pdf"',
    )
    expect(fixture.pdfCalls).toHaveLength(1)
    expect(fixture.pdfCalls[0]?.from.toISOString()).toBe('2026-11-01T03:00:00.000Z')
  })

  test('período inválido é 400', async () => {
    const fixture = createFixture()

    const response = await fixture.get('/client/me/delivery-proofs-pdf?from=ontem')

    expect(response.status).toBe(400)
    expect(fixture.pdfCalls).toEqual([])
  })

  test('as três rotas exigem deliveries.track', async () => {
    const fixture = createFixture(['invoices.read'])

    const responses = await Promise.all([
      fixture.get(`/client/me/deliveries/${ACCESS_KEY}/proofs`),
      fixture.get(`/client/me/deliveries/${ACCESS_KEY}/proofs/1`),
      fixture.get('/client/me/delivery-proofs-pdf'),
    ])

    expect(responses.map((response) => response.status)).toEqual([403, 403, 403])
  })
})
