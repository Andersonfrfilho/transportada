/* Copyright (c) 2026 Ada Technology. MIT License. */

export const ASSISTANT_SUGGESTION_IDS = [
  'late',
  'in_transit_today',
  'open_occurrences',
  'period_summary',
  'returns',
  'help',
] as const
export type AssistantSuggestionId = (typeof ASSISTANT_SUGGESTION_IDS)[number]

export const ASSISTANT_QUESTION_MAX_LENGTH = 300

export type AssistantPeriod = Readonly<{ from: string; until: string }>

type AssistantNoteCard = Readonly<{
  accessKey: string
  number: string
  series: string
}>

/** Os cartões que a API devolve; o texto de cada um mora em `assistant.locale.json`, aqui só dados. */
export type AssistantCard =
  | (AssistantNoteCard &
      Readonly<{
        deliveredAt: string | null
        estimatedArrivalAt: string | null
        stage: string
        type: 'delivery'
      }>)
  | (AssistantNoteCard & Readonly<{ hasThumbnail: boolean; proofs: number; type: 'note_proofs' }>)
  | (AssistantNoteCard &
      Readonly<{
        occurrences: readonly Readonly<{ decided: boolean; openedAt: string; typeName: string }>[]
        type: 'note_occurrences'
      }>)
  | Readonly<{ search: string | null; status: 'late' | 'transit'; type: 'see_all' }>
  | Readonly<{ type: 'note_not_found' }>
  | Readonly<{
      byType: readonly Readonly<{ resolved: number; total: number; typeName: string }>[]
      open: number
      period: AssistantPeriod
      type: 'open_occurrences'
    }>
  | Readonly<{
      delivered: number
      inTransit: number
      late: number
      onTime: number
      period: AssistantPeriod
      returned: number
      total: number
      type: 'period_summary'
      value: Readonly<{ delivered: string; inTransit: string; total: string }>
      waiting: number
      withEstimate: number
    }>
  | Readonly<{
      period: AssistantPeriod
      reasons: readonly Readonly<{ count: number; reason: string | null }>[]
      returned: number
      type: 'returns'
    }>
  | Readonly<{
      city: string
      delivered: number
      issuedToDeliveredHours: number | null
      loadedToDeliveredHours: number | null
      period: AssistantPeriod
      state: string
      type: 'city_delivery_time'
    }>

export type AssistantReply =
  | Readonly<{
      cards: readonly AssistantCard[]
      intent: string
      outcome: 'answered'
      suggestions: readonly AssistantSuggestionId[]
    }>
  | Readonly<{
      outcome: 'unanswered'
      questionId: string
      suggestions: readonly AssistantSuggestionId[]
    }>

export type AssistantQuestionInput =
  | Readonly<{ text: string }>
  | Readonly<{ suggestionId: AssistantSuggestionId }>

export type AssistantQuestionStatus = 'answered' | 'closed' | 'pending'

export type MyAssistantQuestion = Readonly<{
  answer: string | null
  answerReadAt: string | null
  answeredAt: string | null
  askedAt: string
  id: string
  status: AssistantQuestionStatus
  text: string
}>
