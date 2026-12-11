/* Copyright (c) 2026 Ada Technology. MIT License. */
import { hasExactKeys } from '@/modules/shared/objectKeys.service'

/** Spec 355 D2: o grupo do escritório cadastrado. O `groupJid` só viaja para a API; a tela nunca o mostra. */
export type OfficeWhatsappGroup = Readonly<{
  createdAt: string
  enabled: boolean
  groupJid: string
  groupName: string
  id: string
  responsibleUserId: string
  updatedAt: string
}>

export const OFFICE_GROUP_OWNER_KINDS = ['contractor', 'driver', 'office'] as const
export type OfficeGroupOwnerKind = (typeof OFFICE_GROUP_OWNER_KINDS)[number]

/** Um grupo da instância do WhatsApp, com o dono atual (`null` se livre). */
export type AvailableOfficeGroup = Readonly<{
  groupJid: string
  name: string
  owner: Readonly<{ kind: OfficeGroupOwnerKind }> | null
}>

/** Quem pode ser escolhido como responsável (lista de `settings.manage`, e-mail já mascarado). */
export type OfficeGroupCandidate = Readonly<{
  maskedEmail: null | string
  name: string
  userId: string
}>

const GROUP_KEYS = [
  'createdAt',
  'enabled',
  'groupJid',
  'groupName',
  'id',
  'responsibleUserId',
  'updatedAt',
] as const
const AVAILABLE_KEYS = ['groupJid', 'name', 'owner'] as const
const OWNER_KEYS = ['kind'] as const
const CANDIDATE_KEYS = ['maskedEmail', 'name', 'userId'] as const

export function isOfficeWhatsappGroup(value: unknown): value is OfficeWhatsappGroup {
  return (
    hasExactKeys(value, GROUP_KEYS) &&
    typeof value.createdAt === 'string' &&
    typeof value.enabled === 'boolean' &&
    typeof value.groupJid === 'string' &&
    typeof value.groupName === 'string' &&
    typeof value.id === 'string' &&
    typeof value.responsibleUserId === 'string' &&
    typeof value.updatedAt === 'string'
  )
}

export function isAvailableOfficeGroup(value: unknown): value is AvailableOfficeGroup {
  if (
    !hasExactKeys(value, AVAILABLE_KEYS) ||
    typeof value.groupJid !== 'string' ||
    typeof value.name !== 'string'
  ) {
    return false
  }
  const owner = value.owner
  if (owner === null) return true
  return (
    hasExactKeys(owner, OWNER_KEYS) &&
    (OFFICE_GROUP_OWNER_KINDS as readonly unknown[]).includes(owner.kind)
  )
}

export function isOfficeGroupCandidate(value: unknown): value is OfficeGroupCandidate {
  return (
    hasExactKeys(value, CANDIDATE_KEYS) &&
    (value.maskedEmail === null || typeof value.maskedEmail === 'string') &&
    typeof value.name === 'string' &&
    typeof value.userId === 'string'
  )
}
