/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.5: o aviso de pergunta respondida vai pelo trilho persistente `notification.v1`, só por e-mail, com chave
 * de deduplicação por pergunta, e nem o texto da pergunta nem o da resposta entram no payload nem no texto de partida.
 */
import { NOTIFICATION_CHANNEL } from '@adatechnology/notification-contracts'
import { describe, expect, test } from 'bun:test'

import { createContractorAssistantAnsweredNotifier } from '../../src/contractor-portal/infrastructure/contractor-assistant-answered-notifier.gateway.js'
import {
  NOTIFICATION_CATALOG,
  NOTIFICATION_TEMPLATE_KEY,
} from '../../src/notification/domain/notification-catalog.constant.js'

const INPUT = { companyId: 'company-1', questionId: 'question-1', userId: 'user-1' }

describe('aviso de pergunta respondida (spec 354 T4.5)', () => {
  test('envia uma notificação por e-mail com o id da pergunta e a chave de deduplicação dela', async () => {
    const sent: Record<string, unknown>[] = []
    const notify = createContractorAssistantAnsweredNotifier({
      logger: { warn: () => undefined },
      portalUrl: ' https://portal.exemplo.com.br ',
      send: async (params) => {
        sent.push({ ...params })
      },
    })
    await notify(INPUT)
    expect(sent).toEqual([
      {
        category: 'trip',
        companyId: 'company-1',
        dedupeKey: 'assistant-answered:question-1',
        payload: {
          linkMinhasPerguntas: 'https://portal.exemplo.com.br',
          questionId: 'question-1',
        },
        recipientUserId: 'user-1',
        templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_CONTRACTOR_ASSISTANT_ANSWERED,
      },
    ])
  })

  test('falha do envio é registrada pelo nome do erro e não sobe', async () => {
    const warnings: unknown[] = []
    const notify = createContractorAssistantAnsweredNotifier({
      logger: { warn: (event, meta) => warnings.push({ event, meta }) },
      send: async () => {
        throw new TypeError('queue down: texto da resposta')
      },
    })
    await expect(notify(INPUT)).resolves.toBeUndefined()
    expect(warnings).toEqual([
      {
        event: 'contractor_assistant_answered_notice_failed',
        meta: { companyId: 'company-1', errorName: 'TypeError' },
      },
    ])
  })

  test('sem endereço do portal configurado o aviso sai com o link vazio, nunca com texto da pergunta', async () => {
    const sent: Record<string, unknown>[] = []
    const notify = createContractorAssistantAnsweredNotifier({
      logger: { warn: () => undefined },
      send: async (params) => {
        sent.push({ ...params })
      },
    })
    await notify(INPUT)
    expect(sent[0]?.payload).toEqual({ linkMinhasPerguntas: '', questionId: 'question-1' })
  })

  test('o texto de partida é só e-mail, só com a variável do endereço e sem lugar para a pergunta ou a resposta', () => {
    const entry = NOTIFICATION_CATALOG.find(
      (item) => item.templateKey === NOTIFICATION_TEMPLATE_KEY.TRIP_CONTRACTOR_ASSISTANT_ANSWERED,
    )
    expect(entry?.channels).toEqual([NOTIFICATION_CHANNEL.EMAIL])
    expect(entry?.placeholders).toEqual(['linkMinhasPerguntas'])
    expect(entry?.templates.email?.body).toContain('{{linkMinhasPerguntas}}')
    expect(entry?.templates.email?.body).not.toMatch(/\{\{(?!linkMinhasPerguntas\}\})/u)
    expect(entry?.templates.email?.subject).not.toContain('{{')
  })
})
