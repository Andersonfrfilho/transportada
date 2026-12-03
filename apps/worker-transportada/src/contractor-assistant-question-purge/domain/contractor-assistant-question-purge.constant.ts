/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.8 (A7): a pergunta do portal tratada é apagada 180 dias depois de tratada; o texto é conteúdo do cliente.
 */

export const CONTRACTOR_ASSISTANT_QUESTION_PURGE_JOB = 'contractor-assistant-question.purge'

/** Decisão do dono: tratada (respondida, automática ou descartada) há mais de 180 dias sai do banco. */
export const CONTRACTOR_ASSISTANT_QUESTION_RETENTION_DAYS = 180

/** Lotes curtos: cada um é um `DELETE` que trava só as linhas que apaga. */
export const CONTRACTOR_ASSISTANT_QUESTION_PURGE_BATCH_SIZE = 500

/** Teto de lotes por ciclo: o que sobrar espera a próxima batida, e o log diz que sobrou. */
export const CONTRACTOR_ASSISTANT_QUESTION_PURGE_MAX_BATCHES = 100

const MILLISECONDS_PER_DAY = 86_400_000

/** Pergunta tratada antes deste instante já passou de 180 dias. */
export function resolveContractorAssistantQuestionPurgeCutoff(now: Date): Date {
  return new Date(
    now.getTime() - CONTRACTOR_ASSISTANT_QUESTION_RETENTION_DAYS * MILLISECONDS_PER_DAY,
  )
}
