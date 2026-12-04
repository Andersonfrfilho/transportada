/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  PORTAL_QUESTIONS_FAILURE,
  PortalQuestionsRequestError,
} from './portalQuestionsClient.service'
import type {
  PortalQuestionBulkItem,
  PortalQuestionGroup,
  PortalQuestionRow,
} from './portalQuestions.types'

export const PORTAL_QUESTIONS_PAGE_SIZE = 20
/** O servidor recusa mais de 100 ids por chamada em massa. */
export const PORTAL_QUESTIONS_BULK_LIMIT = 100

export function portalQuestionsPageCount(total: number, perPage: number): number {
  return Math.max(1, Math.ceil(total / perPage))
}

export function isPortalQuestionPending(row: PortalQuestionRow): boolean {
  return row.status === 'pending'
}

/** As ações em massa do servidor aceitam até 100 ids; a ação de grupo junta os pendentes de cada grupo. */
export function collectGroupPendingIds(groups: readonly PortalQuestionGroup[]): readonly string[] {
  return [...new Set(groups.flatMap((group) => group.pendingQuestionIds))]
}

export type PortalQuestionBulkSummary = Readonly<Record<PortalQuestionBulkItem['outcome'], number>>

export function summarizePortalQuestionBulk(
  items: readonly PortalQuestionBulkItem[],
): PortalQuestionBulkSummary {
  const summary = { already_handled: 0, done: 0, failed: 0, not_found: 0 }
  for (const item of items) summary[item.outcome] += 1

  return summary
}

function outcomeOfRejection(reason: unknown): PortalQuestionBulkItem['outcome'] {
  if (!(reason instanceof PortalQuestionsRequestError)) return 'failed'
  if (reason.failure === PORTAL_QUESTIONS_FAILURE.ALREADY_HANDLED) return 'already_handled'
  if (reason.failure === PORTAL_QUESTIONS_FAILURE.NOT_FOUND) return 'not_found'

  return 'failed'
}

/** A resposta é uma por pergunta no servidor: uma que falha (outra pessoa já tratou) não derruba as demais. */
export async function answerManyPortalQuestions(
  input: Readonly<{
    answer: string
    answerOne: (params: Readonly<{ answer: string; id: string }>) => Promise<void>
    ids: readonly string[]
  }>,
): Promise<readonly PortalQuestionBulkItem[]> {
  const settled = await Promise.allSettled(
    input.ids.map((id) => input.answerOne({ answer: input.answer, id })),
  )

  return settled.map((result, index) => ({
    id: input.ids[index] ?? '',
    outcome: result.status === 'fulfilled' ? 'done' : outcomeOfRejection(result.reason),
  }))
}

export function chunkPortalQuestionIds(ids: readonly string[]): readonly (readonly string[])[] {
  return Array.from({ length: Math.ceil(ids.length / PORTAL_QUESTIONS_BULK_LIMIT) }, (_, index) =>
    ids.slice(index * PORTAL_QUESTIONS_BULK_LIMIT, (index + 1) * PORTAL_QUESTIONS_BULK_LIMIT),
  )
}
