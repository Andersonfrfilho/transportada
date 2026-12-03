/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.5: o aviso por e-mail a quem perguntou, pelo trilho `notification.v1` (a API produz, o worker entrega, com
 * outbox e nova tentativa). **Sem o corpo da resposta nem a pergunta**: o payload carrega só o id da pergunta e o endereço do portal, e quem lê
 * é quem entra no portal. `dedupeKey` por pergunta: responder duas vezes nunca avisa duas. Falha é registrada pelo nome
 * do erro e não sobe: a resposta já está gravada.
 */
import {
  NOTIFICATION_CATEGORY,
  NOTIFICATION_TEMPLATE_KEY,
} from '../../notification/domain/notification-catalog.constant.js'
import type { ContractorAssistantAnsweredNotifier } from '../application/assistant/contractor-assistant-question-admin.use-case.js'

type Logger = { warn(event: string, meta?: Record<string, unknown>): void }

export const CONTRACTOR_ASSISTANT_ANSWERED_LOG = {
  failed: 'contractor_assistant_answered_notice_failed',
} as const

export function createContractorAssistantAnsweredNotifier(input: {
  readonly logger: Logger
  /** Endereço do portal (`CONTRACTOR_PORTAL_URL`); ausente, o e-mail sai sem o endereço. */
  readonly portalUrl?: string | undefined
  readonly send: (params: {
    readonly category: string
    readonly companyId: string
    readonly dedupeKey: string
    readonly payload: object
    readonly recipientUserId: string
    readonly templateKey: string
  }) => Promise<unknown>
}): ContractorAssistantAnsweredNotifier {
  const linkMinhasPerguntas = input.portalUrl?.trim()
  return async ({ companyId, questionId, userId }) => {
    try {
      await input.send({
        category: NOTIFICATION_CATEGORY.TRIP,
        companyId,
        dedupeKey: `assistant-answered:${questionId}`,
        payload: { linkMinhasPerguntas: linkMinhasPerguntas ?? '', questionId },
        recipientUserId: userId,
        templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_CONTRACTOR_ASSISTANT_ANSWERED,
      })
    } catch (error) {
      input.logger.warn(CONTRACTOR_ASSISTANT_ANSWERED_LOG.failed, {
        companyId,
        errorName: error instanceof Error ? error.name : typeof error,
      })
    }
  }
}
