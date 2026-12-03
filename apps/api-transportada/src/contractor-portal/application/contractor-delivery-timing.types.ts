/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7/T6.8 (RF-B1, RF-B2): o que as rotas de tempo do relatório devolvem. Tempo é sempre em minutos
 * (média arredondada); `label: null` é "sem informação"; documento de cliente (CNPJ) nunca sai, só o nome.
 */

export const OCCURRENCE_STAGES = ['firstResponse', 'decision', 'resolution'] as const
export type OccurrenceStage = (typeof OCCURRENCE_STAGES)[number]

export type ContractorOccurrenceStageRow = {
  readonly averageMinutes: number
  readonly samples: number
  readonly stage: OccurrenceStage
  readonly typeName: string
}

/** Só as etapas com ao menos uma ocorrência que tem os dois carimbos; etapa sem amostra não aparece. */
export type ContractorOccurrenceStages = {
  readonly rows: readonly ContractorOccurrenceStageRow[]
}

export type ContractorRecipientDwellRow = {
  readonly averageMinutes: number
  readonly deliveries: number
  readonly label: string | null
  readonly medianMinutes: number
  readonly overOneHour: number
}

export type ContractorRecipientDwell = {
  /** Entregas em que chegada e baixa foram gravadas juntas: ficam fora da conta (intervalo zero por construção). */
  readonly recordedTogether: number
  /** Clientes com ao menos uma permanência medida; a lista traz no máximo 50, do mais lento ao mais rápido. */
  readonly recipientTotal: number
  readonly rows: readonly ContractorRecipientDwellRow[]
}
