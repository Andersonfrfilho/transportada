/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.2: dublês da rota de origem do pedido — repositório em memória com duas empresas (tenant negativo), que
 * registra cada consulta, e o roteador com autenticação que pode recusar.
 */
import { stubCompanyFiscalEnvironment } from './company-fiscal-environment.fixture'
import { stubUserPictureExistence } from './user-picture-existence.fixture'
import { appliedMigrations } from './health.fixture'
import {
  authenticatedContext,
  COMPANY_CONTEXT,
  CORRELATION_ID,
  FRONTEND_ORIGIN,
} from './freight-region-http.fixture'
import { HealthService } from '../../src/health/health.service'
import { createRequestHandler } from '../../src/http/request-handler.service'
import { createRouter } from '../../src/http/router.service'
import { AuthorizationService } from '../../src/identity/application/authorization.service'
import type { CompanyContext } from '../../src/identity/domain/tenant-context'
import { ApiError } from '../../src/shared/api.error'
import {
  createReadWhatsAppCommandOriginUseCase,
  type WhatsAppCommandOriginLookup,
  type WhatsAppCommandOriginRepositoryPort,
} from '../../src/whatsapp-commands/application/whatsapp-command-origin.use-case.js'
import { createWhatsAppCommandOriginRoutes } from '../../src/whatsapp-commands/presentation/whatsapp-command-origin.routes.js'

export const COMPANY_ID = COMPANY_CONTEXT.companyId
export const OTHER_COMPANY_ID = '00000000-0000-4000-8000-0000000355ff'
export const BATCH_ID = '00000000-0000-4000-8000-0000000352c1'
export const INVOICE_ID = '00000000-0000-4000-8000-0000000352c2'
export const META_BATCH_ID = '00000000-0000-4000-8000-0000000352c3'
export const NO_REQUEST_ID = '00000000-0000-4000-8000-0000000352c4'
export const OTHER_COMPANY_BATCH_ID = '00000000-0000-4000-8000-0000000352c5'
export const REMOVED_GROUP_BATCH_ID = '00000000-0000-4000-8000-0000000352c6'
export const GROUP_JID = '120363000000000355@g.us'
export const PHONE = '5511911110001'
export const REQUESTED_AT = '2026-12-10T12:00:00.000Z'
export const ALL_READ: CompanyContext['permissions'] = new Set([
  'billing.read',
  'cte.read',
] as const)
export const CTE_ONLY: CompanyContext['permissions'] = new Set(['cte.read'] as const)
export const BILLING_ONLY: CompanyContext['permissions'] = new Set(['billing.read'] as const)
export const NO_READ: CompanyContext['permissions'] = new Set(['fleet.read'] as const)

type StoredOrigin = Awaited<ReturnType<WhatsAppCommandOriginRepositoryPort['findLatest']>>

/** Chave `empresa|kind|id`: uma consulta de outra empresa não acha a linha, como o `where company_id` do banco. */
function key(input: WhatsAppCommandOriginLookup): string {
  return `${input.companyId}|${input.documentKind}|${input.documentId}`
}

export function createOriginFixture(
  input: {
    readonly authenticated?: boolean
    readonly permissions?: CompanyContext['permissions']
  } = {},
) {
  const rows = new Map<string, StoredOrigin>([
    [
      key({ companyId: COMPANY_ID, documentId: BATCH_ID, documentKind: 'cte_batch' }),
      {
        channel: 'evolution_group',
        groupName: 'Escritório — CT-e',
        requestedAt: new Date(REQUESTED_AT),
        requesterPhone: PHONE,
      },
    ],
    [
      key({ companyId: COMPANY_ID, documentId: INVOICE_ID, documentKind: 'billing_invoice' }),
      {
        channel: 'evolution_group',
        groupName: 'Escritório — CT-e',
        requestedAt: new Date(REQUESTED_AT),
        requesterPhone: PHONE,
      },
    ],
    [
      key({ companyId: COMPANY_ID, documentId: META_BATCH_ID, documentKind: 'cte_batch' }),
      {
        channel: 'meta_direct',
        groupName: null,
        requestedAt: new Date(REQUESTED_AT),
        requesterPhone: null,
      },
    ],
    [
      key({ companyId: COMPANY_ID, documentId: REMOVED_GROUP_BATCH_ID, documentKind: 'cte_batch' }),
      {
        channel: 'evolution_group',
        groupName: null,
        requestedAt: new Date(REQUESTED_AT),
        requesterPhone: PHONE,
      },
    ],
    [
      key({
        companyId: OTHER_COMPANY_ID,
        documentId: OTHER_COMPANY_BATCH_ID,
        documentKind: 'cte_batch',
      }),
      {
        channel: 'evolution_group',
        groupName: 'Outra empresa',
        requestedAt: new Date(REQUESTED_AT),
        requesterPhone: '5511999990000',
      },
    ],
  ])
  const calls: WhatsAppCommandOriginLookup[] = []
  const repository: WhatsAppCommandOriginRepositoryPort = {
    async findLatest(lookup) {
      calls.push(lookup)
      return rows.get(key(lookup)) ?? null
    },
  }
  const context = authenticatedContext(input.permissions ?? ALL_READ)
  const authorization = new AuthorizationService()
  const router = createRouter({
    authentication: {
      async authenticate() {
        if (input.authenticated === false) {
          throw new ApiError({
            code: 'UNAUTHENTICATED',
            message: 'Authentication required',
            status: 401,
          })
        }
        return context.identity
      },
    },
    authorization: {
      authorize(value, policy) {
        authorization.authorize(value, policy)
      },
    },
    companyFiscalEnvironment: stubCompanyFiscalEnvironment(),
    healthService: new HealthService({
      database: {
        async close() {},
        async healthCheck() {
          return { healthy: true }
        },
      },
      identityReadiness: {
        async checkReadiness() {
          return true
        },
      },
      migrationStatus: appliedMigrations(),
    }),
    rateLimitWindows: { consume: async () => ({ allowed: true }) },
    routes: createWhatsAppCommandOriginRoutes({
      readOrigin: createReadWhatsAppCommandOriginUseCase({ repository }),
    }),
    tenantContext: {
      async resolveCompany() {
        return context
      },
    },
    userPictureExistence: stubUserPictureExistence(),
  })
  const handleRequest = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router,
  })
  return {
    calls,
    handle: (request: Request) => handleRequest(request, { timeout() {} }),
  }
}
