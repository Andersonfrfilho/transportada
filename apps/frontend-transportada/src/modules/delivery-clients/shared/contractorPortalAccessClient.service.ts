/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import type { PortalAccessAccount, PortalAccessInvite } from './contractorPortalAccess.types'
import {
  PORTAL_ACCESS_ERROR,
  PortalAccessRequestError,
  portalAccessAccountFromApi,
  portalAccessAccountsFromApi,
  portalConversationFromApi,
} from './contractorPortalAccess.validation'

const CONTRACTORS_PATH = '/contractors'
const COMPANY_USERS_PATH = '/company-users'

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

/**
 * Spec 348 T9 (D25): tudo o que a seção "Acesso ao portal" fala com a API. Todas as rotas exigem
 * `users.manage` — dar acesso a alguém de fora é a mesma decisão de convidar usuário.
 */
export type ContractorPortalAccessClient = Readonly<{
  invite: (
    input: Readonly<{ body: PortalAccessInvite; contractorId: string }>,
  ) => Promise<PortalAccessAccount>
  list: (contractorId: string) => Promise<readonly PortalAccessAccount[]>
  remove: (input: Readonly<{ contractorId: string; membershipId: string }>) => Promise<void>
  /** O convite é da pessoa, não do vínculo: reenviar é a rota da tela de usuários. */
  resendInvitation: (userId: string) => Promise<void>
  setAccountConversation: (
    input: Readonly<{ contractorId: string; enabled: boolean; membershipId: string }>,
  ) => Promise<PortalAccessAccount>
  setContractorConversation: (
    input: Readonly<{ contractorId: string; enabled: boolean }>,
  ) => Promise<boolean>
  /** Spec 354 RF-B6: "Mostrar Coletas no portal" do cliente; a resposta tem a mesma forma da conversa. */
  setContractorPickups: (
    input: Readonly<{ contractorId: string; enabled: boolean }>,
  ) => Promise<boolean>
}>

function readErrorCode(payload: unknown): string {
  if (typeof payload === 'object' && payload !== null && 'error' in payload) {
    const error = (payload as { error?: unknown }).error
    if (typeof error === 'object' && error !== null && 'code' in error) {
      const code = (error as { code?: unknown }).code
      if (typeof code === 'string') return code
    }
  }
  return PORTAL_ACCESS_ERROR.REQUEST_FAILED
}

async function request(
  input: Readonly<{
    body?: unknown
    dependencies: ClientDependencies
    method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'
    path: string
  }>,
): Promise<unknown> {
  const accessToken = await input.dependencies.getAccessToken()
  const headers: Record<string, string> = { authorization: `Bearer ${accessToken}` }
  if (input.body !== undefined) headers['content-type'] = 'application/json'

  let response: Response
  try {
    response = await input.dependencies.fetch(
      new Request(`${input.dependencies.apiUrl}${input.path}`, {
        ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
        cache: 'no-store',
        headers,
        method: input.method,
      }),
    )
  } catch {
    throw new PortalAccessRequestError(PORTAL_ACCESS_ERROR.REQUEST_FAILED)
  }

  const rawBody = await response.text()
  let payload: unknown
  try {
    payload = rawBody.length === 0 ? {} : (JSON.parse(rawBody) as unknown)
  } catch {
    throw new PortalAccessRequestError(PORTAL_ACCESS_ERROR.RESPONSE_INVALID)
  }
  if (!response.ok) throw new PortalAccessRequestError(readErrorCode(payload))
  return payload
}

export function createContractorPortalAccessClient(
  dependencies: ClientDependencies,
): ContractorPortalAccessClient {
  const base = (contractorId: string) => `${CONTRACTORS_PATH}/${encodeURIComponent(contractorId)}`
  return {
    async invite({ body, contractorId }) {
      return portalAccessAccountFromApi(
        await request({
          body,
          dependencies,
          method: 'POST',
          path: `${base(contractorId)}/portal-invitations`,
        }),
      )
    },
    async list(contractorId) {
      return portalAccessAccountsFromApi(
        await request({ dependencies, method: 'GET', path: `${base(contractorId)}/portal-users` }),
      )
    },
    async remove({ contractorId, membershipId }) {
      await request({
        dependencies,
        method: 'DELETE',
        path: `${base(contractorId)}/portal-users/${encodeURIComponent(membershipId)}`,
      })
    },
    async resendInvitation(userId) {
      await request({
        dependencies,
        method: 'POST',
        path: `${COMPANY_USERS_PATH}/${encodeURIComponent(userId)}/invitation`,
      })
    },
    async setAccountConversation({ contractorId, enabled, membershipId }) {
      return portalAccessAccountFromApi(
        await request({
          body: { conversationEnabled: enabled },
          dependencies,
          method: 'PATCH',
          path: `${base(contractorId)}/portal-users/${encodeURIComponent(membershipId)}`,
        }),
      )
    },
    async setContractorConversation({ contractorId, enabled }) {
      return portalConversationFromApi(
        await request({
          body: { enabled },
          dependencies,
          method: 'PUT',
          path: `${base(contractorId)}/portal-conversation`,
        }),
      )
    },
    async setContractorPickups({ contractorId, enabled }) {
      return portalConversationFromApi(
        await request({
          body: { enabled },
          dependencies,
          method: 'PUT',
          path: `${base(contractorId)}/portal-pickups`,
        }),
      )
    },
  }
}

export function getContractorPortalAccessClient(): ContractorPortalAccessClient {
  return createContractorPortalAccessClient({
    apiUrl: getIdentityEnvironment().apiBaseUrl,
    fetch: (input, init) => fetch(input, init),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })
}
