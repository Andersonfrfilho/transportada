/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B4: a configuração "Portal do contratante", por empresa. Sem linha é resposta válida (o padrão),
 * não 404. A empresa e o ator vêm só do contexto autenticado.
 */
import type { ClientIpResolver } from '../../http/client-ip.service.js'
import { defineRoute } from '../../http/router.service.js'
import {
  API_COMPANY_SETTINGS_CONTRACTOR_PORTAL_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import type {
  ContractorPortalSettingsValues,
  ContractorPortalStoredSettings,
  SaveContractorPortalSettingsParams,
} from '../application/contractor-portal-settings.port.js'
import { parseContractorPortalSettingsBody } from './contractor-portal-settings.schema.js'

const SETTINGS_MANAGE_POLICY = { permission: 'settings.manage', scope: 'company' } as const
const NO_STORE_HEADERS = { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE }

type Dependencies = {
  readonly get: {
    execute(params: { readonly companyId: string }): Promise<ContractorPortalStoredSettings>
  }
  readonly resolveClientIp: ClientIpResolver
  readonly save: {
    execute(params: SaveContractorPortalSettingsParams): Promise<ContractorPortalStoredSettings>
  }
}

type SaveInput = ContractorPortalSettingsValues & {
  readonly correlationId: string
  readonly ipAddress: string
}

export function createContractorPortalSettingsRoutes(
  dependencies: Dependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<undefined>({
      async handle({ context }): Promise<Response> {
        return settingsResponse(
          await dependencies.get.execute({ companyId: context.scope.companyId }),
        )
      },
      method: 'GET',
      parse: () => undefined,
      pathname: API_COMPANY_SETTINGS_CONTRACTOR_PORTAL_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
    defineRoute<SaveInput>({
      async handle({ context, input }): Promise<Response> {
        return settingsResponse(
          await dependencies.save.execute({
            assistantEnabled: input.assistantEnabled,
            companyId: context.scope.companyId,
            correlationId: input.correlationId,
            coverageCitiesEnabled: input.coverageCitiesEnabled,
            inactiveRecipientDays: input.inactiveRecipientDays,
            ipAddress: input.ipAddress,
            recommendationsEnabled: input.recommendationsEnabled,
            userId: context.scope.userId,
          }),
        )
      },
      method: 'PUT',
      parse: async ({ correlationId, request }) => ({
        correlationId,
        ipAddress: dependencies.resolveClientIp(request),
        ...(await parseContractorPortalSettingsBody(request)),
      }),
      pathname: API_COMPANY_SETTINGS_CONTRACTOR_PORTAL_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
  ]
}

/** Lista branca de campos: o objeto do repositório nunca é espalhado na resposta. */
function settingsResponse(settings: ContractorPortalStoredSettings): Response {
  const data = {
    assistantEnabled: settings.assistantEnabled,
    coverageCitiesEnabled: settings.coverageCitiesEnabled,
    inactiveRecipientDays: settings.inactiveRecipientDays,
    recommendationsEnabled: settings.recommendationsEnabled,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
  }

  return new Response(JSON.stringify({ data }), { headers: NO_STORE_HEADERS, status: 200 })
}
