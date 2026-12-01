/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T5: o que o portal precisa para o botão de WhatsApp. Lista fechada (só o número da
 * empresa); sem número configurado responde `null` e a tela esconde o botão.
 */
import { defineRoute } from '../../http/router.service.js'
import { API_CLIENT_SUPPORT_PATH, JSON_CONTENT_TYPE } from '../../shared/api.constant.js'
import type { ContractorSupport } from '../application/read-contractor-support.use-case.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const

export type ContractorSupportRoutesDependencies = {
  readonly readSupport: {
    execute(input: { readonly companyId: string }): Promise<ContractorSupport>
  }
}

export function createContractorSupportRoutes(
  dependencies: ContractorSupportRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        const support = await dependencies.readSupport.execute({
          companyId: context.scope.companyId,
        })

        return new Response(JSON.stringify({ data: { whatsapp: support.whatsapp } }), {
          headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
          status: 200,
        })
      },
      method: 'GET',
      parse: () => ({}) as Record<string, never>,
      pathname: API_CLIENT_SUPPORT_PATH,
      policy: TRACK_POLICY,
    }),
  ]
}
