/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */

export type PurgeHandledContractorAssistantQuestionsInput = {
  /** Pergunta tratada (`handled_at`) antes deste instante é apagada; pendente nunca. */
  readonly before: Date
  readonly limit: number
}

/** Apaga **um lote** de perguntas tratadas há tempo demais e devolve quantas saíram. */
export type PurgeHandledContractorAssistantQuestions = (
  input: PurgeHandledContractorAssistantQuestionsInput,
) => Promise<number>
