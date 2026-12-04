/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B1: `GET /client/me/recommendations/recipients`. Só período, página, busca e ordenação entram; o recorte
 * sai do vínculo no caso de uso, e a resposta passa pelo schema fechado antes de sair.
 */
import { defineRoute } from '../../http/router.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { HTTP_ERROR, JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import type {
  ContractorCoverageCity,
  ContractorServedRecipients,
  ListContractorServedRecipientsFilter,
} from '../application/contractor-recommendation.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import {
  CONTRACTOR_RECOMMENDATION_PAGE_SIZE_DEFAULT,
  CONTRACTOR_RECOMMENDATION_PAGE_SIZE_MAX,
  CONTRACTOR_RECOMMENDATION_SEARCH_MAX_LENGTH,
  CONTRACTOR_SERVED_RECIPIENT_DEFAULT_DIRECTION,
  CONTRACTOR_SERVED_RECIPIENT_DEFAULT_SORT,
  CONTRACTOR_SERVED_RECIPIENT_SORT_KEYS,
  CONTRACTOR_SORT_DIRECTIONS,
  type ContractorServedRecipientSortKey,
  type ContractorSortDirection,
} from '../domain/contractor-recommendation.policy.js'
import { contractorCoverageCitiesSchema } from '../domain/contractor-coverage.schema.js'
import { contractorServedRecipientsSchema } from '../domain/contractor-recommendation.schema.js'
import { parseContractorPeriod } from './contractor-delivery.routes.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const
export const SERVED_RECIPIENTS_PATH = '/client/me/recommendations/recipients'
const RECOMMENDATION_RATE_LIMIT = {
  maxRequests: 60,
  scope: 'contractor-recommendations',
  store: 'postgres',
  windowSeconds: 300,
} as const
export const COVERAGE_CITIES_PATH = '/client/me/recommendations/coverage-cities'

type RecipientsInput = {
  readonly filter: ListContractorServedRecipientsFilter
  readonly period: ContractorDeliveryPeriod
}

export type ContractorRecommendationRoutesDependencies = {
  readonly readCoverageCities: {
    execute(input: { readonly context: CompanyContext }): Promise<readonly ContractorCoverageCity[]>
  }
  readonly readServedRecipients: {
    execute(input: {
      readonly context: CompanyContext
      readonly filter: ListContractorServedRecipientsFilter
      readonly period: ContractorDeliveryPeriod
    }): Promise<ContractorServedRecipients>
  }
}

export function createContractorRecommendationRoutes(
  dependencies: ContractorRecommendationRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<RecipientsInput>({
      async handle({ context, input }): Promise<Response> {
        const recipients = await dependencies.readServedRecipients.execute({
          context: context.scope,
          filter: input.filter,
          period: input.period,
        })

        return new Response(
          JSON.stringify({ data: contractorServedRecipientsSchema.parse(recipients) }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: ({ request }) => {
        const query = new URL(request.url).searchParams
        return { filter: parseServedRecipientsFilter(query), period: parseContractorPeriod(query) }
      },
      pathname: SERVED_RECIPIENTS_PATH,
      policy: TRACK_POLICY,
      rateLimit: RECOMMENDATION_RATE_LIMIT,
    }),
    defineRoute<undefined>({
      async handle({ context }): Promise<Response> {
        const cities = await dependencies.readCoverageCities.execute({ context: context.scope })

        return new Response(
          JSON.stringify({ data: contractorCoverageCitiesSchema.parse({ cities }) }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: () => undefined,
      pathname: COVERAGE_CITIES_PATH,
      policy: TRACK_POLICY,
      rateLimit: RECOMMENDATION_RATE_LIMIT,
    }),
  ]
}

function invalidRequest(): ApiError {
  return new ApiError(HTTP_ERROR.invalidRequest)
}

function parseBoundedInteger(value: string | null, fallback: number, max: number): number {
  if (value === null) return fallback
  if (!/^[1-9]\d{0,8}$/u.test(value)) throw invalidRequest()
  const parsed = Number(value)
  if (parsed > max) throw invalidRequest()

  return parsed
}

function parseChoice<TChoice extends string>(
  value: string | null,
  choices: readonly TChoice[],
  fallback: TChoice,
): TChoice {
  if (value === null) return fallback
  const choice = choices.find((candidate) => candidate === value)
  if (choice === undefined) throw invalidRequest()

  return choice
}

function parseServedRecipientsFilter(query: URLSearchParams): ListContractorServedRecipientsFilter {
  const search = query.get('q')?.trim() ?? ''
  if (search.length > CONTRACTOR_RECOMMENDATION_SEARCH_MAX_LENGTH) throw invalidRequest()
  const inactive = query.get('inactive')
  if (inactive !== null && inactive !== 'true' && inactive !== 'false') throw invalidRequest()
  const sort: ContractorServedRecipientSortKey = parseChoice(
    query.get('sort'),
    CONTRACTOR_SERVED_RECIPIENT_SORT_KEYS,
    CONTRACTOR_SERVED_RECIPIENT_DEFAULT_SORT,
  )
  const direction: ContractorSortDirection = parseChoice(
    query.get('direction'),
    CONTRACTOR_SORT_DIRECTIONS,
    CONTRACTOR_SERVED_RECIPIENT_DEFAULT_DIRECTION,
  )

  return {
    direction,
    onlyInactive: inactive === 'true',
    page: parseBoundedInteger(query.get('page'), 1, Number.MAX_SAFE_INTEGER),
    perPage: parseBoundedInteger(
      query.get('perPage'),
      CONTRACTOR_RECOMMENDATION_PAGE_SIZE_DEFAULT,
      CONTRACTOR_RECOMMENDATION_PAGE_SIZE_MAX,
    ),
    search: search === '' ? undefined : search,
    sort,
  }
}
