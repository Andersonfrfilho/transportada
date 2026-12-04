/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 C1: `GET /client/me/delivery-breakdowns?from&to`. Só o período entra; o recorte do contratante sai de
 * `resolveScope` no caso de uso, e a resposta passa pelo schema fechado antes de sair (nada excedente vaza).
 */
import { defineRoute } from '../../http/router.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import type { ContractorDeliveryBreakdowns } from '../application/contractor-delivery-breakdown.types.js'
import { contractorDeliveryBreakdownsSchema } from '../domain/contractor-delivery-breakdown.schema.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import { parseContractorPeriod } from './contractor-delivery.routes.js'
import { CONTRACTOR_REPORT_RATE_LIMIT } from './contractor-report-rate-limit.constant.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
export const DELIVERY_BREAKDOWNS_PATH = '/client/me/delivery-breakdowns'

export type ContractorDeliveryBreakdownRoutesDependencies = {
  readonly readDeliveryBreakdowns: {
    execute(input: {
      readonly context: CompanyContext
      readonly period: ContractorDeliveryPeriod
    }): Promise<ContractorDeliveryBreakdowns>
  }
}

export function createContractorDeliveryBreakdownRoutes(
  dependencies: ContractorDeliveryBreakdownRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<{ readonly period: ContractorDeliveryPeriod }>({
      async handle({ context, input }): Promise<Response> {
        const breakdowns = await dependencies.readDeliveryBreakdowns.execute({
          context: context.scope,
          period: input.period,
        })

        return new Response(
          JSON.stringify({ data: contractorDeliveryBreakdownsSchema.parse(breakdowns) }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: ({ request }) => ({
        period: parseContractorPeriod(new URL(request.url).searchParams),
      }),
      pathname: DELIVERY_BREAKDOWNS_PATH,
      policy: TRACK_POLICY,
      rateLimit: CONTRACTOR_REPORT_RATE_LIMIT,
    }),
  ]
}
