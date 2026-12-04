/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { DISTRIBUTION_INELIGIBILITY_REASONS } from '../../src/nfe-distribution-pull/domain/distribution-eligibility.policy.js'
import {
  JOB_CATALOG,
  JOB_FAILURE_OUTCOMES,
  JOB_MAXIMUM_INTERVAL_SECONDS,
  JOB_OUTCOMES,
  JOB_TICK_INTERVAL_SECONDS,
  JOB_WRAPPER_OUTCOMES,
  SCHEDULED_JOBS,
  isJobOutcome,
  isScheduledJob,
} from '../../src/shared/job-catalog.constant.js'

/**
 * Cópia por valor entre quatro apps que não importam código umas das outras: a lista literal se
 * repete aqui de propósito, para a paridade ser assertada em vez de suposta.
 */
const CATALOG = [
  {
    failureOutcomes: [
      'company_disabled',
      'not_opted_in',
      'missing_synthetic_membership',
      'certificate_missing',
      'certificate_not_yet_valid',
      'certificate_expired',
      'cooldown_active',
    ],
    job: 'nfe.distribution.pull',
    minimumIntervalSeconds: 300,
  },
  {
    failureOutcomes: [
      'anp_unreachable',
      'anp_week_not_published',
      'anp_malformed_workbook',
      'aneel_unreachable',
      'aneel_empty_slice',
    ],
    job: 'fuel.price.pull',
    minimumIntervalSeconds: 86_400,
  },
  {
    failureOutcomes: [
      'provider_unreachable',
      'malformed_response',
      'credential_missing',
      'document_unavailable',
    ],
    job: 'nfse.status.pull',
    minimumIntervalSeconds: 300,
  },
  {
    failureOutcomes: ['queue_unreachable', 'template_missing'],
    job: 'notification.schedules.run',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 057: a rotina só toca o próprio banco — o que pode dar errado é o imprevisto, e o
     * invólucro já tem nome para ele. */
    failureOutcomes: [],
    job: 'trip.location.purge',
    minimumIntervalSeconds: 86_400,
  },
  {
    /** O provedor é o único de fora que ela toca, e é a única coisa que pode faltar. */
    failureOutcomes: ['identity_provider_unreachable'],
    job: 'identity.document.backfill',
    minimumIntervalSeconds: 86_400,
  },
  {
    failureOutcomes: [],
    job: 'geocoding.backfill',
    minimumIntervalSeconds: 3600,
  },
  {
    /** ADR-0062: `deferred` preserva a chance paga do endereço, então nada aqui é falha do ciclo. */
    failureOutcomes: [],
    job: 'geocoding.refine',
    minimumIntervalSeconds: 3600,
  },
  {
    /** Spec 144 T014: a rotina só pergunta à API; a única falha própria é não conseguir perguntar. */
    failureOutcomes: ['settlement_request_failed'],
    job: 'whatsapp.command.settle',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 145 D19: a prévia só toca o próprio banco — o imprevisto já tem nome no invólucro. */
    failureOutcomes: [],
    job: 'trip.cargo-layout.purge',
    minimumIntervalSeconds: 86_400,
  },
  {
    /** Spec 150 T406: a janela vencida do limitador só toca o próprio banco. */
    failureOutcomes: [],
    job: 'rate-limit.window.purge',
    minimumIntervalSeconds: 3600,
  },
  {
    /** Spec 161 RF21: a foto de ocorrência vencida só toca o próprio banco e o bucket. */
    failureOutcomes: [],
    job: 'trip.occurrence-attachment.purge',
    minimumIntervalSeconds: 86_400,
  },
  {
    failureOutcomes: [],
    job: 'trip.occurrence-upload.expire',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 183 T702c2: o pedido de upload do anexo da conversa, vencido, só toca o próprio banco e o bucket. */
    failureOutcomes: [],
    job: 'occurrence-conversation.upload.expire',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 222 RF-B: a leitura do canhoto por máquina. O worker só reporta; o veredito é da API. */
    failureOutcomes: [
      'object_unavailable',
      'unsupported_media',
      'too_large',
      'decode_timeout',
      'api_unreachable',
    ],
    job: 'trip.canhoto.read',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 264: o ciclo descobre e entrega a transcrição ao executor em processo (contract.md §5.8). */
    failureOutcomes: ['already_running', 'runner_lock_expired'],
    job: 'conversation.audio.transcribe',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 237 T4.8: a retenção dos dados da planilha só toca o próprio banco e o bucket. */
    failureOutcomes: [],
    job: 'cargo-preview.retention.apply',
    minimumIntervalSeconds: 86_400,
  },
  {
    /** Spec 248 T2.3: só toca o próprio banco e o bucket; nasce pausada, roda por disparo manual. */
    failureOutcomes: [],
    job: 'nfe.recipient-email.backfill',
    minimumIntervalSeconds: 86_400,
  },
  {
    /** Fornecedor externo com cota mensal: o teto real é a cota, o piso de uma hora é cortesia. */
    failureOutcomes: [
      'provider_unreachable',
      'provider_unauthorized',
      'malformed_response',
      'credential_unreadable',
    ],
    job: 'holiday.provider.pull',
    minimumIntervalSeconds: 3600,
  },
  {
    /** Spec 248 T4.4b: o aviso que a viagem não mandou; o worker pede, a API envia. Nasce pausada. */
    failureOutcomes: ['api_unreachable', 'api_unauthorized'],
    job: 'occurrence.automatic-mail.sweep',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 248 T4.10: o alerta do retorno vencido da contratante; o worker faz tudo. Nasce pausada. */
    failureOutcomes: ['notification_failed'],
    job: 'occurrence.contractor-reply.alert',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 299 T1.2: o lembrete ao motorista na hora certa; o worker pede, a API envia. Nasce pausada. */
    failureOutcomes: ['api_unreachable'],
    job: 'driver.stop-reminder.dispatch',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 319 T7: devolve ao bot a conversa do WhatsApp vencida; toca só o próprio banco. Nasce pausada. */
    failureOutcomes: [],
    job: 'whatsapp-inbox.chat.expire',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 325 T1.5: gera as ocorrências das contas fixas; toca só o próprio banco. Nasce pausada. */
    failureOutcomes: [],
    job: 'company-expense.occurrence.generate',
    minimumIntervalSeconds: 86_400,
  },
  {
    /** Spec 325 T7.4: avisa as contas a vencer; idempotente pelo registro de enviado. Nasce pausada. */
    failureOutcomes: [],
    job: 'company-expense.reminder.send',
    minimumIntervalSeconds: 3_600,
  },
  {
    /** Spec 339 T4: entrega os avisos do pedido de coleta, expira e alerta pedido parado. Nasce pausada. */
    failureOutcomes: [],
    job: 'pickup-request.notify',
    minimumIntervalSeconds: 300,
  },
  {
    /** Spec 354 T4.8: apaga a pergunta do portal tratada há mais de 180 dias. */
    failureOutcomes: [],
    job: 'contractor-assistant-question.purge',
    minimumIntervalSeconds: 86_400,
  },
] as const

describe('cron job catalog', () => {
  test('matches the API catalog: same routines, same order, same floors, same vocabularies', () => {
    expect(JOB_CATALOG).toEqual(CATALOG)
    expect(SCHEDULED_JOBS).toEqual(CATALOG.map((entry) => entry.job))
  })

  test('agrees with the API on the tick and on the ceiling that keeps interval from becoming a pause', () => {
    expect(JOB_TICK_INTERVAL_SECONDS).toBe(300)
    expect(JOB_MAXIMUM_INTERVAL_SECONDS).toBe(7_776_000)
    for (const entry of JOB_CATALOG) {
      expect(entry.minimumIntervalSeconds).toBeGreaterThanOrEqual(JOB_TICK_INTERVAL_SECONDS)
      expect(entry.minimumIntervalSeconds).toBeLessThanOrEqual(JOB_MAXIMUM_INTERVAL_SECONDS)
    }
  })

  test('writes the same four lifecycle codes the wrapper writes on the other side', () => {
    expect(JOB_WRAPPER_OUTCOMES).toEqual([
      'succeeded',
      'cancelled',
      'abandoned',
      'unexpected_error',
    ])
  })

  test('offers each routine the lifecycle codes plus its own failures, and nothing else', () => {
    for (const entry of CATALOG) {
      expect(JOB_FAILURE_OUTCOMES[entry.job]).toEqual(entry.failureOutcomes)
      expect(JOB_OUTCOMES[entry.job]).toEqual([...JOB_WRAPPER_OUTCOMES, ...entry.failureOutcomes])
    }
  })

  /**
   * A rotina não empresta o código da outra: `malformed_response` numa coleta de preço não diria
   * nada ao operador, e é a tradução por rotina que escreve a frase do cartão.
   */
  test('never lends one routine the failure code of another', () => {
    expect(isJobOutcome({ job: 'nfse.status.pull', outcome: 'malformed_response' })).toBe(true)
    expect(isJobOutcome({ job: 'fuel.price.pull', outcome: 'malformed_response' })).toBe(false)
    expect(isScheduledJob('fuel.price.pull')).toBe(true)
    expect(isScheduledJob('fuel.price')).toBe(false)
  })

  /** O vocabulário da distribuição é o que a policy de elegibilidade desta app já publica. */
  test('borrows the distribution vocabulary from the eligibility policy of this app', () => {
    expect(JOB_FAILURE_OUTCOMES['nfe.distribution.pull']).toEqual([
      ...DISTRIBUTION_INELIGIBILITY_REASONS,
    ])
  })
})
