/* Copyright (c) 2026 Ada Technology. MIT License. */
import { isCompletePhone, stripPhone } from '@/modules/shared/phone.service'

import {
  PORTAL_ACCESS_STATUSES,
  type PortalAccessAccount,
  type PortalAccessDraft,
  type PortalAccessDraftErrors,
  type PortalAccessInvite,
  type PortalAccessStatus,
} from './contractorPortalAccess.types'

export const PORTAL_ACCESS_ERROR = {
  REQUEST_FAILED: 'REQUEST_FAILED',
  RESPONSE_INVALID: 'RESPONSE_INVALID',
} as const

/** O mesmo formato que o servidor aceita (`z.email()`): só a forma, a entrega é o convite. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isStatus(value: unknown): value is PortalAccessStatus {
  return PORTAL_ACCESS_STATUSES.some((status) => status === value)
}

function toAccount(value: unknown): PortalAccessAccount | undefined {
  if (!isRecord(value)) return undefined
  const {
    contractorId,
    conversationEnabled,
    email,
    id,
    invitationExpiresAt,
    membershipId,
    name,
    phone,
    status,
    userId,
  } = value
  if (
    typeof contractorId !== 'string' ||
    typeof email !== 'string' ||
    typeof id !== 'string' ||
    typeof membershipId !== 'string' ||
    typeof name !== 'string' ||
    typeof userId !== 'string' ||
    !isStatus(status)
  ) {
    return undefined
  }
  if (invitationExpiresAt !== null && typeof invitationExpiresAt !== 'string') return undefined
  if (typeof phone !== 'string') return undefined
  if (typeof conversationEnabled !== 'boolean') return undefined
  return {
    contractorId,
    conversationEnabled,
    email,
    id,
    invitationExpiresAt,
    membershipId,
    name,
    phone,
    status,
    userId,
  }
}

export class PortalAccessRequestError extends Error {
  public constructor(code: string) {
    super(code)
    this.name = 'PortalAccessRequestError'
  }
}

export function portalAccessAccountsFromApi(payload: unknown): readonly PortalAccessAccount[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) {
    throw new PortalAccessRequestError(PORTAL_ACCESS_ERROR.RESPONSE_INVALID)
  }
  return payload.data.map((item) => {
    const account = toAccount(item)
    if (account === undefined)
      throw new PortalAccessRequestError(PORTAL_ACCESS_ERROR.RESPONSE_INVALID)
    return account
  })
}

export function portalAccessAccountFromApi(payload: unknown): PortalAccessAccount {
  const account = isRecord(payload) ? toAccount(payload.data) : undefined
  if (account === undefined)
    throw new PortalAccessRequestError(PORTAL_ACCESS_ERROR.RESPONSE_INVALID)
  return account
}

/** `PUT /contractors/:id/portal-conversation` (T4b) devolve `{ contractorId, enabled }`. */
export function portalConversationFromApi(payload: unknown): boolean {
  if (isRecord(payload) && isRecord(payload.data) && typeof payload.data.enabled === 'boolean') {
    return payload.data.enabled
  }
  throw new PortalAccessRequestError(PORTAL_ACCESS_ERROR.RESPONSE_INVALID)
}

/** As regras do servidor antes do envio: nome, e-mail com forma de e-mail, telefone opcional com DDD. */
export function validatePortalAccessDraft(draft: PortalAccessDraft): PortalAccessDraftErrors {
  const phone = draft.phone.trim()
  return {
    ...(draft.name.trim() === '' ? { name: 'nameRequired' as const } : {}),
    ...(EMAIL_PATTERN.test(draft.email.trim()) ? {} : { email: 'emailInvalid' as const }),
    ...(phone === '' || isCompletePhone(phone) ? {} : { phone: 'phoneInvalid' as const }),
  }
}

export function buildPortalAccessInvite(draft: PortalAccessDraft): PortalAccessInvite | undefined {
  if (Object.keys(validatePortalAccessDraft(draft)).length > 0) return undefined
  const phone = stripPhone(draft.phone)
  return {
    conversationEnabled: draft.conversationEnabled,
    email: draft.email.trim(),
    name: draft.name.trim(),
    ...(phone === '' ? {} : { phone }),
  }
}
