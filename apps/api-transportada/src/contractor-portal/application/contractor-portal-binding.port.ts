/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'

export type ContractorPortalBinding = {
  readonly contractorId: string
  /**
   * Spec 348 D21/D25: o refino por conta. A conta conversa e trata ocorrência pelo portal só com
   * esta chave **e** a do cliente (`contractors.portal_conversation_enabled`) ligadas.
   */
  readonly conversationEnabled: boolean
  readonly email: string
  readonly id: string
  readonly membershipId: string
  readonly name: string
  readonly userId: string
}

export type ContractorPortalBindingRepositoryPort = {
  bind(input: {
    readonly context: CompanyContext
    readonly contractorId: string
    /** Ausente é desligada no vínculo novo e mantém o valor no vínculo que já existe. */
    readonly conversationEnabled?: boolean
    readonly membershipId: string
  }): Promise<ContractorPortalBinding>
  list(input: {
    readonly context: CompanyContext
    readonly contractorId: string
  }): Promise<readonly ContractorPortalBinding[]>
  /** Spec 348 D25: liga/desliga a conversa de uma conta; vínculo inexistente é 404. */
  setConversation(input: {
    readonly context: CompanyContext
    readonly contractorId: string
    readonly conversationEnabled: boolean
    readonly membershipId: string
  }): Promise<ContractorPortalBinding>
  unbind(input: {
    readonly context: CompanyContext
    readonly contractorId: string
    readonly membershipId: string
  }): Promise<void>
}
