/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B4: `GET /client/me/portal-features`. Só os cinco valores (quatro da configuração e `pickupsEnabled`); a empresa vem do contexto.
 */
import { defineRoute } from '../../http/router.service.js'
import { JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import type { ReadContractorPortalFeaturesUseCase } from '../application/read-contractor-portal-features.use-case.js'
import { CONTRACTOR_REPORT_RATE_LIMIT } from './contractor-report-rate-limit.constant.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
export const PORTAL_FEATURES_PATH = '/client/me/portal-features'

export function createContractorPortalFeaturesRoutes(dependencies: {
  readonly readPortalFeatures: ReadContractorPortalFeaturesUseCase
}): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<undefined>({
      async handle({ context }): Promise<Response> {
        const features = await dependencies.readPortalFeatures({ context: context.scope })

        return new Response(
          JSON.stringify({
            data: {
              assistantEnabled: features.assistantEnabled,
              coverageCitiesEnabled: features.coverageCitiesEnabled,
              inactiveRecipientDays: features.inactiveRecipientDays,
              pickupsEnabled: features.pickupsEnabled,
              recommendationsEnabled: features.recommendationsEnabled,
            },
          }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: () => undefined,
      pathname: PORTAL_FEATURES_PATH,
      policy: TRACK_POLICY,
      rateLimit: CONTRACTOR_REPORT_RATE_LIMIT,
    }),
  ]
}
