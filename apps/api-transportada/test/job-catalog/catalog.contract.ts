/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { DISTRIBUTION_INELIGIBILITY_REASONS } from '../../src/companies/domain/distribution-eligibility.policy.js'
import { JOB_SCHEDULE_MINIMUM_INTERVAL_SECONDS } from '../../src/database/job-schedule.schema.js'
import {
  JOB_CATALOG,
  JOB_FAILURE_OUTCOMES,
  JOB_MAXIMUM_INTERVAL_SECONDS,
  JOB_MINIMUM_INTERVAL_SECONDS,
  JOB_OUTCOME_MAX_LENGTH,
  JOB_OUTCOMES,
  JOB_TICK_INTERVAL_SECONDS,
  JOB_WRAPPER_OUTCOMES,
  SCHEDULED_JOBS,
  isJobOutcome,
  isScheduledJob,
} from '../../src/shared/job-catalog.constant.js'
import { migrationsDirectory } from '../database-migration/support.js'

/**
 * Cópia por valor entre quatro apps que não importam código umas das outras: a lista literal se
 * repete aqui de propósito, para a paridade ser assertada em vez de suposta — a mesma disciplina de
 * `fuel-catalog/catalog.contract.ts`.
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
    /** Achado [3] da revisão de 23/09 (spec 179): o pedido de upload vencido só toca o próprio banco e o bucket. */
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

/**
 * O relógio não nasce inteiro numa migration só: cada rotina nova semeia a linha dela na sua. Ler só
 * a primeira faria o teste dizer que a rotina nova "não foi semeada" quando ela foi — e faria a
 * ausência de verdade passar despercebida na rotina seguinte.
 */
const SEED_MIGRATIONS = [
  '20260823175600_job_schedule_registry',
  '20260826101924_tough_killraven',
  '20260829224254_identity_document_backfill_job',
  '20260901214952_geocoding_backfill_job',
  '20260902003000_geocoding_backfill_hourly',
  '20260905130000_geocoded_address_paid_refinement',
  '20260912153407_whatsapp_command_settlement',
  '20260913210300_trip_cargo_layout_purge_job',
  '20260915233000_rate_limit_windows',
  '20260922112706_trip_occurrence_attachment_purge_job',
  '20260924033423_lumpy_scalphunter',
  '20260925152805_occurrence_conversation_upload_expire_job',
  '20261002120000_trip_canhoto_read_job',
  '20261007133324_cargo_preview_retention',
  '20261008164340_nfe_recipient_email_backfill_job',
  '20261009040622_holiday_provider_import',
  '20261012180100_occurrence_automatic_mail_sweep_job',
  '20261012154238_conversation_audio_transcribe_job',
  '20261013010226_occurrence_contractor_reply_alert_job',
  '20261106232509_driver_stop_reminders',
  '20261111003528_whatsapp_inbox_chat_expire_job',
  '20261113201500_company_expense_occurrence_job',
  '20261114160259_company_expense_reminder_job',
  '20261115140000_pickup_request_notifications',
  '20261203212442_contractor_assistant_question_purge_job',
  '20261115150000_integration_api_keys',
  '20261115160000_pickup_request_extras',
] as const

describe('job catalog', () => {
  test('names every routine, in the order the clock seeds them', () => {
    expect(JOB_CATALOG).toEqual(CATALOG)
    expect(SCHEDULED_JOBS).toEqual(CATALOG.map((entry) => entry.job))
  })

  test('recognizes a routine by name, and refuses one it never heard of', () => {
    expect(isScheduledJob('fuel.price.pull')).toBe(true)
    expect(isScheduledJob('fuel.price')).toBe(false)
    expect(isScheduledJob(undefined)).toBe(false)
  })

  /**
   * O piso da rotina nunca pode ser mais fino que a batida: janela abaixo dela é janela que a batida
   * nunca encontra vencida no instante certo, e o banco já recusa pelo CHECK.
   */
  test('never lets a routine ask for a window finer than the tick', () => {
    expect(JOB_SCHEDULE_MINIMUM_INTERVAL_SECONDS).toBe(JOB_TICK_INTERVAL_SECONDS)
    for (const entry of JOB_CATALOG) {
      expect(entry.minimumIntervalSeconds).toBeGreaterThanOrEqual(JOB_TICK_INTERVAL_SECONDS)
      expect(entry.minimumIntervalSeconds).toBeLessThanOrEqual(JOB_MAXIMUM_INTERVAL_SECONDS)
    }
  })

  /**
   * A coleta pública não bate de minuto em minuto: a ANP publica uma vez por semana e a ANEEL
   * homologa por vigência, então o piso dela é o dia — errar a digitação do intervalo não pode
   * virar motivo para a agência nos bloquear.
   */
  test('holds the public collection to one day, and lets the contracted provider run at the tick', () => {
    expect(JOB_MINIMUM_INTERVAL_SECONDS['fuel.price.pull']).toBe(86_400)
    expect(JOB_MINIMUM_INTERVAL_SECONDS['nfse.status.pull']).toBe(JOB_TICK_INTERVAL_SECONDS)
    expect(JOB_MINIMUM_INTERVAL_SECONDS['nfe.distribution.pull']).toBe(JOB_TICK_INTERVAL_SECONDS)
  })

  /**
   * O intervalo que já está gravado não pode ser recusado pelo próprio piso: o seed da migration é
   * o estado inicial de toda instalação, e um piso acima dele faria a primeira edição na tela
   * devolver 422 sobre um valor que o produto escolheu.
   */
  test('accepts every interval the migration already seeded', async () => {
    const seeded = await readSeededIntervals()

    expect(Object.keys(seeded).sort()).toEqual([...SCHEDULED_JOBS].sort())
    for (const [job, intervalSeconds] of Object.entries(seeded)) {
      expect(intervalSeconds).toBeGreaterThanOrEqual(
        JOB_MINIMUM_INTERVAL_SECONDS[job as keyof typeof JOB_MINIMUM_INTERVAL_SECONDS],
      )
      expect(intervalSeconds).toBeLessThanOrEqual(JOB_MAXIMUM_INTERVAL_SECONDS)
    }
  })

  /**
   * Intervalo não é caminho para desligar rotina: desligar tem controle próprio, e ele se anuncia na
   * tela com desde quando e por quem. Janela de um ano seria pausa disfarçada de agendamento.
   */
  test('refuses to let an interval become a silent pause', () => {
    const NINETY_DAYS_IN_SECONDS = 7_776_000
    expect(JOB_MAXIMUM_INTERVAL_SECONDS).toBe(NINETY_DAYS_IN_SECONDS)
  })

  test('gives every routine the same lifecycle vocabulary, written by the wrapper', () => {
    expect(JOB_WRAPPER_OUTCOMES).toEqual([
      'succeeded',
      'cancelled',
      'abandoned',
      'unexpected_error',
    ])
  })

  test('gives each routine its own failure vocabulary', () => {
    for (const entry of CATALOG) {
      expect(JOB_FAILURE_OUTCOMES[entry.job]).toEqual(entry.failureOutcomes)
    }
  })

  /** O vocabulário da distribuição é o que a policy de elegibilidade já publica, não uma segunda lista. */
  test('borrows the distribution vocabulary from the eligibility policy', () => {
    expect(JOB_FAILURE_OUTCOMES['nfe.distribution.pull']).toEqual([
      ...DISTRIBUTION_INELIGIBILITY_REASONS,
    ])
  })

  test('offers each routine the lifecycle codes plus its own failures, and nothing else', () => {
    for (const entry of CATALOG) {
      expect(JOB_OUTCOMES[entry.job]).toEqual([...JOB_WRAPPER_OUTCOMES, ...entry.failureOutcomes])
    }
  })

  /**
   * A rotina não empresta o código da outra: "malformed_response" numa coleta de preço não diria
   * nada ao operador, e é a tradução por rotina que o painel usa para escrever a frase.
   */
  test('never lends one routine the failure code of another', () => {
    expect(isJobOutcome({ job: 'nfse.status.pull', outcome: 'malformed_response' })).toBe(true)
    expect(isJobOutcome({ job: 'fuel.price.pull', outcome: 'malformed_response' })).toBe(false)
    expect(isJobOutcome({ job: 'fuel.price.pull', outcome: 'anp_unreachable' })).toBe(true)
    for (const entry of CATALOG) {
      expect(isJobOutcome({ job: entry.job, outcome: 'succeeded' })).toBe(true)
      expect(isJobOutcome({ job: entry.job, outcome: 'deu ruim' })).toBe(false)
    }
  })

  /** Código estável cabe na coluna e é legível em log: minúscula, sem acento e sem espaço. */
  test('keeps every code short enough for the column, and shaped like a code', () => {
    for (const entry of CATALOG) {
      for (const outcome of [...JOB_WRAPPER_OUTCOMES, ...entry.failureOutcomes]) {
        expect(outcome.length).toBeLessThanOrEqual(JOB_OUTCOME_MAX_LENGTH)
        expect(outcome).toMatch(/^[a-z][a-z0-9_]*$/)
      }
    }
  })

  /** Vocabulário de falha que repete um código do ciclo faria "sucesso" e "falhou" serem a mesma linha. */
  test('keeps the failure vocabulary clear of the lifecycle codes', () => {
    for (const entry of CATALOG) {
      for (const outcome of entry.failureOutcomes) {
        expect(JOB_WRAPPER_OUTCOMES).not.toContain(outcome)
      }
    }
  })
})

async function readSeededIntervals(): Promise<Record<string, number>> {
  const seeded: Record<string, number> = {}
  for (const migration of SEED_MIGRATIONS) {
    const sql = await Bun.file(
      join(migrationsDirectory.pathname, migration, 'migration.sql'),
    ).text()
    // Hífen entra no nome com `trip.cargo-layout.purge`: sem ele a linha semeada passaria calada
    const inserted = /\('([a-z.-]+)',\s*(\d+),/g
    for (const match of sql.matchAll(inserted)) {
      const [, job, intervalSeconds] = match
      if (job === undefined || intervalSeconds === undefined) continue
      seeded[job] = Number(intervalSeconds)
    }

    /**
     * O relógio também é **corrigido** por migration, não só semeado: a população de coordenadas
     * nasceu na batida de cinco minutos e passou para uma hora quando ficou claro que 6.000
     * requisições por hora contra um serviço público gratuito não tinham justificativa.
     *
     * Ler só o `INSERT` faria esta guarda comparar o piso novo com o valor **antigo** e reprovar uma
     * base que na prática está certa — a migration de correção roda logo depois da de criação.
     */
    const updated = /SET\s+"interval_seconds"\s*=\s*(\d+)[\s\S]*?WHERE\s+"job"\s*=\s*'([a-z.-]+)'/g
    for (const match of sql.matchAll(updated)) {
      const [, intervalSeconds, job] = match
      if (job === undefined || intervalSeconds === undefined) continue
      seeded[job] = Number(intervalSeconds)
    }
  }
  return seeded
}
