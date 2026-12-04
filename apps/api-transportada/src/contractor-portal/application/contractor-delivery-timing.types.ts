/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7/T6.8 (RF-B1, RF-B2): o que as rotas de tempo do relatório devolvem. Tempo é sempre em minutos
 * (média arredondada); `label: null` é "sem informação"; documento de cliente (CNPJ) nunca sai, só o nome.
 */

export const OCCURRENCE_STAGES = [
  'firstResponse',
  'deliveredToDriver',
  'decision',
  'resolution',
] as const
export type OccurrenceStage = (typeof OCCURRENCE_STAGES)[number]

export type ContractorOccurrenceStageTiming = {
  /** Nulo quando nenhuma ocorrência do tipo tem as duas pontas da etapa: a tela diz "sem registro ainda". */
  readonly averageMinutes: number | null
  readonly samples: number
  readonly stage: OccurrenceStage
}

/** As etapas sempre listadas (na ordem de `OCCURRENCE_STAGES`) e as ocorrências ainda abertas. */
export type ContractorOccurrenceTimingSummary = {
  /** Quantas ocorrências do recorte foram enviadas à contratante (há mensagem de saída na conversa com ela); zero = o tipo não passa por ela. */
  readonly contractorSentCount: number
  /** Idade média, em minutos, das ocorrências sem nenhum evento `resolved`; nulo sem nenhuma aberta. */
  readonly openAverageAgeMinutes: number | null
  readonly openCount: number
  readonly stages: readonly ContractorOccurrenceStageTiming[]
}

export type ContractorOccurrenceTypeTiming = ContractorOccurrenceTimingSummary & {
  /** Alguma ocorrência do tipo tem tratativa: só então a etapa "tratativa decidida" faz sentido. */
  readonly hasCase: boolean
  readonly typeName: string
}

export type ContractorOccurrenceStages = {
  /** Todas as ocorrências do período juntas, de todos os tipos. */
  readonly overall: ContractorOccurrenceTimingSummary
  readonly types: readonly ContractorOccurrenceTypeTiming[]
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
