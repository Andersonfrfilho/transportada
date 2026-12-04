/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.3: a fila de perguntas que o assistente não soube responder, vista pelo portal. A pergunta é sempre do
 * próprio usuário: empresa e usuário vêm do contexto autenticado, nunca do payload.
 */
import type { ContractorAssistantQuestionDraft } from './contractor-assistant.types.js'

/** O portal só distingue "aguardando", "respondida" e "encerrada" (automática e descartada são triagem da equipe). */
export type ContractorAssistantQuestionPortalStatus = 'answered' | 'closed' | 'pending'

export type ContractorAssistantQuestionView = {
  readonly answer: string | null
  readonly answerReadAt: string | null
  readonly answeredAt: string | null
  readonly askedAt: string
  readonly id: string
  readonly status: ContractorAssistantQuestionPortalStatus
  readonly text: string
}

export type RecordContractorAssistantQuestionParams = {
  readonly companyId: string
  /** O contratante quando o recorte é de um só; `null` para o admin sem vínculo. */
  readonly contractorId: string | null
  readonly draft: ContractorAssistantQuestionDraft
  readonly membershipId: string
  readonly newId: string
  readonly now: Date
  readonly text: string
  readonly userId: string
}

export type OwnContractorAssistantQuestionParams = {
  readonly companyId: string
  /** Recorte atual do usuário: pergunta de um contratante que saiu do vínculo deixa de ser lida e marcada. */
  readonly contractorIds: readonly string[]
  readonly userId: string
}

export type ContractorAssistantQuestionPort = {
  /** Pergunta nova, ou a já gravada (pendente, ou de qualquer estado nas últimas 24 h): `created: false`. */
  readonly recordUnanswered: (
    params: RecordContractorAssistantQuestionParams,
  ) => Promise<{ readonly created: boolean; readonly questionId: string }>
  readonly listOwn: (
    params: OwnContractorAssistantQuestionParams & { readonly limit: number },
  ) => Promise<readonly ContractorAssistantQuestionView[]>
  /** `false` quando a pergunta não existe ou não é do usuário: a rota responde 404 igual nos dois casos. */
  readonly markAnswerRead: (
    params: OwnContractorAssistantQuestionParams & {
      readonly now: Date
      readonly questionId: string
    },
  ) => Promise<boolean>
}
