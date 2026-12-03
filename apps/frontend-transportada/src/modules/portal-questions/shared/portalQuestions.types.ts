/* Copyright (c) 2026 Ada Technology. MIT License. */

export const PORTAL_QUESTIONS_PERMISSION = 'portal-questions.answer'

export const PORTAL_QUESTION_STATUSES = ['pending', 'answered', 'automated', 'dismissed'] as const
export type PortalQuestionStatus = (typeof PORTAL_QUESTION_STATUSES)[number]

export const PORTAL_QUESTION_VIEWS = ['questions', 'groups'] as const
export type PortalQuestionView = (typeof PORTAL_QUESTION_VIEWS)[number]

export const PORTAL_QUESTION_ANSWER_MAX_LENGTH = 2000
export const PORTAL_QUESTION_NOTE_MAX_LENGTH = 500

export type PortalQuestionRow = Readonly<{
  answer: string | null
  answeredAt: string | null
  askedAt: string
  askerName: string | null
  automationNote: string | null
  contractorName: string | null
  handledAt: string | null
  id: string
  status: PortalQuestionStatus
  text: string
}>

export type PortalQuestionGroup = Readonly<{
  count: number
  firstAskedAt: string
  lastAskedAt: string
  pendingCount: number
  pendingQuestionIds: readonly string[]
  sampleText: string
  signature: string
}>

export type PortalQuestionPage<TItem> = Readonly<{
  items: readonly TItem[]
  page: number
  perPage: number
  total: number
}>

export const PORTAL_QUESTION_BULK_OUTCOMES = ['done', 'already_handled', 'not_found'] as const
export type PortalQuestionBulkOutcome = (typeof PORTAL_QUESTION_BULK_OUTCOMES)[number]

export type PortalQuestionBulkItem = Readonly<{
  id: string
  outcome: PortalQuestionBulkOutcome | 'failed'
}>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

export function isPortalQuestionStatus(value: unknown): value is PortalQuestionStatus {
  return PORTAL_QUESTION_STATUSES.some((status) => status === value)
}

export function isPortalQuestionRow(value: unknown): value is PortalQuestionRow {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.askedAt === 'string' &&
    typeof value.text === 'string' &&
    isNullableString(value.answer) &&
    isNullableString(value.answeredAt) &&
    isNullableString(value.askerName) &&
    isNullableString(value.automationNote) &&
    isNullableString(value.contractorName) &&
    isNullableString(value.handledAt) &&
    isPortalQuestionStatus(value.status)
  )
}

export function isPortalQuestionGroup(value: unknown): value is PortalQuestionGroup {
  return (
    isRecord(value) &&
    typeof value.count === 'number' &&
    typeof value.pendingCount === 'number' &&
    typeof value.firstAskedAt === 'string' &&
    typeof value.lastAskedAt === 'string' &&
    typeof value.sampleText === 'string' &&
    typeof value.signature === 'string' &&
    Array.isArray(value.pendingQuestionIds) &&
    value.pendingQuestionIds.every((id) => typeof id === 'string')
  )
}

export function isPortalQuestionBulkItem(value: unknown): value is PortalQuestionBulkItem {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    PORTAL_QUESTION_BULK_OUTCOMES.some((outcome) => outcome === value.outcome)
  )
}
