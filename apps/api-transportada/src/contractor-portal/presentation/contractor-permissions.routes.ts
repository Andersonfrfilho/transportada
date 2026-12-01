/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 D21: `GET /client/me/permissions` diz à tela do portal o que a conta pode fazer além de
 * consultar. Hoje é uma chave só, `occurrenceConversation` — conversar e tratar ocorrência (abrir e
 * ler a conversa, decidir a tratativa, botão "Abrir conversa"). É espelho: quem recusa é o servidor,
 * nas rotas de conversa e de decisão (`CONTRACTOR_CONVERSATION_NOT_AUTHORIZED`, 403).
 *
 * `deliveries.track`, como o resto do portal: a pergunta é sobre a própria conta. Conta sem vínculo
 * nenhum recebe o mesmo `CONTRACTOR_NOT_BOUND` (403) de qualquer rota do portal.
 */
import { defineRoute } from '../../http/router.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { API_CLIENT_PERMISSIONS_PATH, JSON_CONTENT_TYPE } from '../../shared/api.constant.js'

const TRACK_POLICY = { permission: 'deliveries.track', scope: 'company' } as const

export type ContractorPortalPermissions = {
  /** Cliente autorizado **e** vínculo autorizado em pelo menos um cliente da conta. */
  readonly occurrenceConversation: boolean
}

export type ContractorPermissionsRoutesDependencies = {
  readonly readPermissions: (input: {
    readonly context: CompanyContext
  }) => Promise<ContractorPortalPermissions>
}

export function createContractorPermissionsRoutes(
  dependencies: ContractorPermissionsRoutesDependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<Record<string, never>>({
      async handle({ context }): Promise<Response> {
        const permissions = await dependencies.readPermissions({ context: context.scope })

        return new Response(
          JSON.stringify({
            data: { occurrenceConversation: permissions.occurrenceConversation },
          }),
          {
            headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
            status: 200,
          },
        )
      },
      method: 'GET',
      parse: () => ({}) as Record<string, never>,
      pathname: API_CLIENT_PERMISSIONS_PATH,
      policy: TRACK_POLICY,
    }),
  ]
}
