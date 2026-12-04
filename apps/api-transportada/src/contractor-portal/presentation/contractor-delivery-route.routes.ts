/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B4: `GET /client/me/delivery-routes`. Não recebe nada: o recorte do contratante sai de `resolveScope`
 * no caso de uso, e a resposta passa pelo schema fechado antes de sair (nenhuma posição real, id ou placa vaza).
 */
import { defineRoute } from '../../http/router.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import { contractorDeliveryRoutesSchema } from '../domain/contractor-delivery-route.schema.js'
import type { ContractorDeliveryRoute } from '../domain/contractor-delivery-route.policy.js'
import { CONTRACTOR_REPORT_RATE_LIMIT } from './contractor-report-rate-limit.constant.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
export const DELIVERY_ROUTES_PATH = '/client/me/delivery-routes'

export type ContractorDeliveryRouteRoutesDependencies = {
  readonly readDeliveryRoutes: {
    execute(input: {
      readonly context: CompanyContext
    }): Promise<readonly ContractorDeliveryRoute[]>
  }
}

export function createContractorDeliveryRouteRoutes(
  dependencies: ContractorDeliveryRouteRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        const routes = await dependencies.readDeliveryRoutes.execute({ context: context.scope })

        return new Response(
          JSON.stringify({ data: contractorDeliveryRoutesSchema.parse(routes) }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: () => ({}),
      pathname: DELIVERY_ROUTES_PATH,
      policy: TRACK_POLICY,
      rateLimit: CONTRACTOR_REPORT_RATE_LIMIT,
    }),
  ]
}
