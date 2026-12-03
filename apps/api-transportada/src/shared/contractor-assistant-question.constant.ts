/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 A4–A7: os estados da pergunta que o assistente do portal não soube responder. Mora em `shared/` porque o
 * schema (CHECK) e o domínio leem a mesma lista.
 */

export const CONTRACTOR_ASSISTANT_QUESTION_STATUS = {
  answered: 'answered',
  automated: 'automated',
  dismissed: 'dismissed',
  pending: 'pending',
} as const
export type ContractorAssistantQuestionStatus =
  (typeof CONTRACTOR_ASSISTANT_QUESTION_STATUS)[keyof typeof CONTRACTOR_ASSISTANT_QUESTION_STATUS]
export const CONTRACTOR_ASSISTANT_QUESTION_STATUSES = Object.values(
  CONTRACTOR_ASSISTANT_QUESTION_STATUS,
)

/** A6: teto da resposta do funcionário. */
export const CONTRACTOR_ASSISTANT_ANSWER_MAX_LENGTH = 2000
/** A4: a mesma pergunta normalizada do mesmo usuário dentro desta janela não vira linha nova. */
export const CONTRACTOR_ASSISTANT_QUESTION_DEDUPLICATION_HOURS = 24
