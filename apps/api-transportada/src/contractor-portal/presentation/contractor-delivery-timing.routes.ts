/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7/T6.8: `GET /client/me/delivery-breakdowns/occurrence-stages` e `.../recipient-dwell`. Só o período
 * entra (as regras da 353); o recorte do contratante sai de `resolveScope` no caso de uso e a resposta passa pelo
 * schema fechado antes de sair.
 */
import type { ZodType } from 'zod'

import { defineRoute } from '../../http/router.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import type {
  ContractorOccurrenceStages,
  ContractorRecipientDwell,
} from '../application/contractor-delivery-timing.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import {
  contractorOccurrenceStagesSchema,
  contractorRecipientDwellSchema,
} from '../domain/contractor-delivery-timing.schema.js'
import { DELIVERY_BREAKDOWNS_PATH } from './contractor-delivery-breakdown.routes.js'
import { parseContractorPeriod } from './contractor-delivery.routes.js'
import { CONTRACTOR_REPORT_RATE_LIMIT } from './contractor-report-rate-limit.constant.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
export const OCCURRENCE_STAGES_PATH = `${DELIVERY_BREAKDOWNS_PATH}/occurrence-stages`
export const RECIPIENT_DWELL_PATH = `${DELIVERY_BREAKDOWNS_PATH}/recipient-dwell`

type TimingReader<TResult> = {
  execute(input: {
    readonly context: CompanyContext
    readonly period: ContractorDeliveryPeriod
  }): Promise<TResult>
}

export type ContractorDeliveryTimingRoutesDependencies = {
  readonly readOccurrenceStages: TimingReader<ContractorOccurrenceStages>
  readonly readRecipientDwell: TimingReader<ContractorRecipientDwell>
}

function createTimingRoute<TResult>(input: {
  readonly pathname: string
  readonly reader: TimingReader<TResult>
  readonly schema: ZodType
}) {
  return defineRoute<{ readonly period: ContractorDeliveryPeriod }>({
    async handle({ context, input: parsed }): Promise<Response> {
      const result = await input.reader.execute({ context: context.scope, period: parsed.period })

      return new Response(JSON.stringify({ data: input.schema.parse(result) }), {
        headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
        status: 200,
      })
    },
    method: 'GET',
    parse: ({ request }) => ({
      period: parseContractorPeriod(new URL(request.url).searchParams),
    }),
    pathname: input.pathname,
    policy: TRACK_POLICY,
    rateLimit: CONTRACTOR_REPORT_RATE_LIMIT,
  })
}

export function createContractorDeliveryTimingRoutes(
  dependencies: ContractorDeliveryTimingRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    createTimingRoute({
      pathname: OCCURRENCE_STAGES_PATH,
      reader: dependencies.readOccurrenceStages,
      schema: contractorOccurrenceStagesSchema,
    }),
    createTimingRoute({
      pathname: RECIPIENT_DWELL_PATH,
      reader: dependencies.readRecipientDwell,
      schema: contractorRecipientDwellSchema,
    }),
  ]
}
