/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T2.1: dublês do cadastro do grupo do escritório — repositório em memória com duas empresas (para o tenant
 * negativo), registro de auditoria e o roteador com autenticação que pode recusar.
 */
import { stubCompanyFiscalEnvironment } from './company-fiscal-environment.fixture'
import { stubUserPictureExistence } from './user-picture-existence.fixture'
import { appliedMigrations } from './health.fixture'
import { COMPANY_CONTEXT, FRONTEND_ORIGIN, CORRELATION_ID } from './freight-region-http.fixture'
import { authenticatedContext } from './freight-region-http.fixture'
import { HealthService } from '../../src/health/health.service'
import { createRequestHandler } from '../../src/http/request-handler.service'
import { createRouter } from '../../src/http/router.service'
import { AuthorizationService } from '../../src/identity/application/authorization.service'
import type { CompanyContext } from '../../src/identity/domain/tenant-context'
import type {
  OfficeWhatsappGroupAuditEvent,
  OfficeWhatsappGroupRepositoryPort,
  OfficeWhatsappGroupView,
} from '../../src/office-whatsapp-groups/application/office-whatsapp-group.use-case.js'
import { createOfficeWhatsappGroupUseCase } from '../../src/office-whatsapp-groups/application/office-whatsapp-group.use-case.js'
import { createOfficeWhatsappGroupRoutes } from '../../src/office-whatsapp-groups/presentation/office-whatsapp-group.routes.js'
import { ApiError } from '../../src/shared/api.error.js'

export const COMPANY_ID = COMPANY_CONTEXT.companyId
export const OTHER_COMPANY_ID = '00000000-0000-4000-8000-0000000355ff'
export const ACTOR_USER_ID = COMPANY_CONTEXT.userId
export const RESPONSIBLE_USER_ID = '00000000-0000-4000-8000-0000000355a1'
export const NOT_ELIGIBLE_USER_ID = '00000000-0000-4000-8000-0000000355a2'
export const OWN_GROUP_ID = '00000000-0000-4000-8000-0000000355b1'
export const OTHER_COMPANY_GROUP_ID = '00000000-0000-4000-8000-0000000355b2'
export const MISSING_GROUP_ID = '00000000-0000-4000-8000-0000000355b3'
export const GROUP_JID = '120363000000000355@g.us'
export const OTHER_GROUP_JID = '120363000000000356@g.us'
/** Quem cadastra e já pode emitir CT-e: pode nomear qualquer responsável elegível. */
export const MANAGE: CompanyContext['permissions'] = new Set([
  'cte.manage',
  'cte.submit',
  'settings.manage',
] as const)
/** Só `settings.manage`: pode nomear a si mesmo, nunca delegar o que não tem (revisão final, item 2). */
export const MANAGE_ONLY: CompanyContext['permissions'] = new Set(['settings.manage'] as const)
export const NO_MANAGE: CompanyContext['permissions'] = new Set([
  'cte.submit',
  'fleet.manage',
  'fleet.read',
] as const)

export type GroupOwnerKind = 'contractor' | 'driver' | 'office'

export function groupView(
  overrides: Partial<OfficeWhatsappGroupView> & { readonly companyId?: string } = {},
): OfficeWhatsappGroupView & { readonly companyId: string } {
  return {
    companyId: COMPANY_ID,
    createdAt: '2026-12-10T12:00:00.000Z',
    enabled: true,
    groupJid: GROUP_JID,
    groupName: 'Escritório — CT-e',
    id: OWN_GROUP_ID,
    responsibleUserId: RESPONSIBLE_USER_ID,
    updatedAt: '2026-12-10T12:00:00.000Z',
    ...overrides,
  }
}

export function createFakeOfficeGroupRepository(
  input: {
    readonly owners?: ReadonlyMap<string, GroupOwnerKind>
    readonly rows?: readonly (OfficeWhatsappGroupView & { readonly companyId: string })[]
  } = {},
) {
  const rows = [
    ...(input.rows ?? [
      groupView(),
      groupView({
        companyId: OTHER_COMPANY_ID,
        groupJid: OTHER_GROUP_JID,
        groupName: 'Outra empresa',
        id: OTHER_COMPANY_GROUP_ID,
      }),
    ]),
  ]
  const calls = { create: [] as unknown[], remove: [] as unknown[], update: [] as unknown[] }
  const strip = (row: (typeof rows)[number]): OfficeWhatsappGroupView => {
    const view = { ...row }
    Reflect.deleteProperty(view, 'companyId')
    return view
  }
  const repository: OfficeWhatsappGroupRepositoryPort = {
    async create(value) {
      calls.create.push(value)
      const row = groupView({
        companyId: value.companyId,
        groupJid: value.groupJid,
        groupName: value.groupName,
        id: crypto.randomUUID(),
        responsibleUserId: value.responsibleUserId,
      })
      rows.push(row)
      return strip(row)
    },
    async findOwner({ companyId, groupJid }) {
      const office = rows.find((row) => row.companyId === companyId && row.groupJid === groupJid)
      if (office !== undefined) return 'office'
      return input.owners?.get(groupJid) ?? null
    },
    async isEligibleResponsible({ companyId, userId }) {
      return companyId === COMPANY_ID && userId !== NOT_ELIGIBLE_USER_ID
    },
    async list({ companyId }) {
      return rows.filter((row) => row.companyId === companyId).map(strip)
    },
    async remove(value) {
      calls.remove.push(value)
      const index = rows.findIndex(
        (row) => row.companyId === value.companyId && row.id === value.id,
      )
      if (index === -1) return null
      const [removed] = rows.splice(index, 1)
      return strip(removed!)
    },
    async update(value) {
      calls.update.push(value)
      const row = rows.find((item) => item.companyId === value.companyId && item.id === value.id)
      if (row === undefined) return null
      if (value.enabled !== undefined) row.enabled = value.enabled
      if (value.responsibleUserId !== undefined) row.responsibleUserId = value.responsibleUserId
      return strip(row)
    },
  }
  return { calls, repository, rows }
}

export function createOfficeGroupFixture(
  input: {
    readonly authenticated?: boolean
    readonly owners?: ReadonlyMap<string, GroupOwnerKind>
    readonly permissions?: CompanyContext['permissions']
  } = {},
) {
  const fake = createFakeOfficeGroupRepository(
    input.owners === undefined ? {} : { owners: input.owners },
  )
  const audit: OfficeWhatsappGroupAuditEvent[] = []
  const useCase = createOfficeWhatsappGroupUseCase({
    audit: { record: async (event) => void audit.push(event) },
    listEvolutionGroups: async () => [
      { groupJid: GROUP_JID, name: 'Escritório — CT-e' },
      { groupJid: OTHER_GROUP_JID, name: 'Livre' },
    ],
    repository: fake.repository,
  })
  const context = authenticatedContext(input.permissions ?? MANAGE)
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
    routes: createOfficeWhatsappGroupRoutes({ useCase }),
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
    audit,
    fake,
    handle: (request: Request) => handleRequest(request, { timeout() {} }),
    useCase,
  }
}
