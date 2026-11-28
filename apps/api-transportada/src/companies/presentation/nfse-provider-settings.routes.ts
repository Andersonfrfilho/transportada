/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 345 T2.4: o provedor da NFS-e por empresa. A empresa e o ator vêm só do contexto autenticado.
 */
import type { ClientIpResolver } from '../../http/client-ip.service.js'
import { defineRoute } from '../../http/router.service.js'
import {
  API_COMPANY_SETTINGS_NFSE_PROVIDER_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import type {
  NfseProviderSettings,
  SaveNfseProviderSettingsParams,
} from '../application/nfse-provider-settings.port.js'
import { parseNfseProviderSettingsBody } from './nfse-provider-settings.schema.js'

const SETTINGS_MANAGE_POLICY = { permission: 'settings.manage', scope: 'company' } as const
const NO_STORE_HEADERS = { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE }

type Dependencies = {
  readonly get: { execute(params: { readonly companyId: string }): Promise<NfseProviderSettings> }
  readonly resolveClientIp: ClientIpResolver
  readonly save: {
    execute(params: SaveNfseProviderSettingsParams): Promise<NfseProviderSettings>
  }
}

type SaveInput = {
  readonly correlationId: string
  readonly ipAddress: string
  readonly provider: SaveNfseProviderSettingsParams['provider']
}

export function createNfseProviderSettingsRoutes(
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
      pathname: API_COMPANY_SETTINGS_NFSE_PROVIDER_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
    defineRoute<SaveInput>({
      async handle({ context, input }): Promise<Response> {
        return settingsResponse(
          await dependencies.save.execute({
            companyId: context.scope.companyId,
            correlationId: input.correlationId,
            ipAddress: input.ipAddress,
            provider: input.provider,
            userId: context.scope.userId,
          }),
        )
      },
      method: 'PUT',
      parse: async ({ correlationId, request }) => ({
        correlationId,
        ipAddress: dependencies.resolveClientIp(request),
        ...(await parseNfseProviderSettingsBody(request)),
      }),
      pathname: API_COMPANY_SETTINGS_NFSE_PROVIDER_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
  ]
}

/** Lista branca de campos: o objeto do repositório nunca é espalhado na resposta. */
function settingsResponse(settings: NfseProviderSettings): Response {
  const data = {
    certificate: {
      expiresAt: settings.certificate.expiresAt?.toISOString() ?? null,
      ready: settings.certificate.ready,
    },
    fiscalEnvironment: settings.fiscalEnvironment,
    profiles: {
      active: settings.profiles.active,
      withoutNationalTaxation: settings.profiles.withoutNationalTaxation,
    },
    provider: settings.provider,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
  }

  return new Response(JSON.stringify({ data }), { headers: NO_STORE_HEADERS, status: 200 })
}
