/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { defineRoute } from '../../http/router.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { API_CLIENT_PROFILE_PATH, JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import type { ContractorProfile } from '../application/read-contractor-profile.use-case.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const

export type ContractorProfileRoutesDependencies = {
  readonly readProfile: {
    execute(input: { readonly context: CompanyContext }): Promise<ContractorProfile>
  }
}

/** Spec 348 T10: sem parâmetro nem query — o perfil é sempre o da conta do token. */
export function createContractorProfileRoutes(
  dependencies: ContractorProfileRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        const profile = await dependencies.readProfile.execute({ context: context.scope })

        return new Response(
          JSON.stringify({
            data: {
              chatAuthorized: profile.chatAuthorized,
              companies: profile.companies.map((company) => ({
                displayName: company.displayName,
                taxId: company.taxId,
              })),
            },
          }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: () => ({}) as Record<string, never>,
      pathname: API_CLIENT_PROFILE_PATH,
      policy: TRACK_POLICY,
    }),
  ]
}
