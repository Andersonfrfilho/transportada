/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Filtros salvos do modal de PDF de comprovantes do portal: lista por usuário, lida e trocada inteira. A chave
 * de armazenamento é fixa no servidor; nada do payload escolhe empresa, usuário ou chave.
 */
import { defineRoute } from '../../http/router.service.js'
import { parseBody } from '../../http/request-parsing.service.js'
import {
  API_CLIENT_PROOF_EXPORT_FILTERS_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import type { ContractorSavedProofFilters } from '../application/contractor-saved-proof-filters.use-case.js'
import {
  savedProofFiltersSchema,
  type SavedProofFilters,
} from '../domain/contractor-saved-proof-filter.policy.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const

const SAVE_RATE_LIMIT = {
  maxRequests: 30,
  scope: 'contractor-proof-export-filters',
  store: 'postgres',
  windowSeconds: 300,
} as const

export type ContractorSavedProofFilterRoutesDependencies = {
  readonly filters: ContractorSavedProofFilters
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status: 200,
  })
}

export function createContractorSavedProofFilterRoutes(
  dependencies: ContractorSavedProofFilterRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        const data = await dependencies.filters.read({ context: context.scope })
        return json({ data })
      },
      method: 'GET',
      parse: () => ({}),
      pathname: API_CLIENT_PROOF_EXPORT_FILTERS_PATH,
      policy: TRACK_POLICY,
    }),
    defineRoute<{ readonly filters: SavedProofFilters }>({
      async handle({ context, input }): Promise<Response> {
        const data = await dependencies.filters.replace({
          context: context.scope,
          filters: input.filters,
        })
        return json({ data })
      },
      method: 'PUT',
      async parse({ request }) {
        const body = await parseBody(savedProofFiltersSchema, request)
        return { filters: body }
      },
      pathname: API_CLIENT_PROOF_EXPORT_FILTERS_PATH,
      policy: TRACK_POLICY,
      rateLimit: SAVE_RATE_LIMIT,
    }),
  ]
}
