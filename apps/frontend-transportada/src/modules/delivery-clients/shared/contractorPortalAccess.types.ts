/* Copyright (c) 2026 Ada Technology. MIT License. */

/**
 * Spec 348 T9 (D25): uma conta do portal amarrada à contratante. ⚠️ Cópia por valor do que
 * `GET /contractors/:id/portal-users` devolve — o bundle não carrega código da API.
 *
 * `status` segue a regra da tela de usuários: `invited` enquanto o convite está pendente,
 * `suspended` com o vínculo desligado, `active` no resto. `conversationEnabled` é o refino por conta
 * da autorização de conversa (D21, T4b): só vale com a chave da contratante também ligada.
 */
export const PORTAL_ACCESS_STATUSES = ['active', 'invited', 'suspended'] as const
export type PortalAccessStatus = (typeof PORTAL_ACCESS_STATUSES)[number]

export type PortalAccessAccount = Readonly<{
  contractorId: string
  conversationEnabled: boolean
  email: string
  id: string
  invitationExpiresAt: string | null
  membershipId: string
  name: string
  phone: string
  status: PortalAccessStatus
  userId: string
}>

export type PortalAccessInvite = Readonly<{
  conversationEnabled: boolean
  email: string
  name: string
  phone?: string
}>

export type PortalAccessDraft = Readonly<{
  conversationEnabled: boolean
  email: string
  name: string
  phone: string
}>

export const EMPTY_PORTAL_ACCESS_DRAFT: PortalAccessDraft = {
  conversationEnabled: false,
  email: '',
  name: '',
  phone: '',
}

export type PortalAccessDraftErrors = Readonly<
  Partial<Record<'email' | 'name' | 'phone', 'emailInvalid' | 'nameRequired' | 'phoneInvalid'>>
>
