/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */

export type VerifiedWhatsAppPhone = {
  readonly userId: string
  readonly verifiedAt: Date
}

export type WhatsAppPhoneBinding = {
  readonly phone: string
  readonly userId: string
  readonly verifiedAt: Date | undefined
}

export type WhatsAppPhoneVerificationRequest = {
  readonly attemptCount: number
  readonly codeHash: string
  readonly companyId: string
  readonly consumedAt: Date | undefined
  readonly expiresAt: Date
  readonly id: string
  readonly phone: string
  readonly userId: string
}

export type OpenWhatsAppPhoneVerificationInput = {
  readonly codeHash: string
  readonly companyId: string
  readonly expiresAt: Date
  readonly id: string
  readonly phone: string
  readonly userId: string
}

/** Quem fez, em que empresa e sob que pedido: o telefone nunca entra na trilha sem máscara. */
export type WhatsAppPhoneAuditInput = {
  readonly actorUserId: string
  readonly companyId: string
  readonly correlationId: string
}

export type CompleteWhatsAppPhoneVerificationInput = {
  readonly audit: WhatsAppPhoneAuditInput
  readonly phone: string
  readonly requestId: string
  readonly userId: string
  readonly verifiedAt: Date
}

export type WhatsAppPhoneRepositoryPort = {
  /** O número de exibição do canal ativo da empresa; ausente ou vazio devolve `undefined`. */
  readonly findCompanyNumber: (input: { readonly companyId: string }) => Promise<string | undefined>
  /**
   * Fecha o pedido, libera o vínculo **vencido** de outra pessoa na mesma chave (`phone_key`, as duas
   * grafias do nono dígito), grava o vínculo verificado e a trilha — tudo na mesma transação.
   * `stale` quando o pedido já foi fechado por outra mensagem; número verificado de outra pessoa
   * dentro da validade lança `WhatsAppPhoneTakenError` e nada é gravado.
   */
  readonly completeVerification: (
    input: CompleteWhatsAppPhoneVerificationInput,
  ) => Promise<'stale' | 'verified'>
  /** Colisão: o pedido morre e a tentativa fica na trilha, na mesma transação. */
  readonly closeRequestAfterCollision: (
    input: CompleteWhatsAppPhoneVerificationInput,
  ) => Promise<void>
  /**
   * O administrador grava o número já verificado (sem pedido de código): libera o vínculo **vencido** de outra pessoa na
   * mesma chave, faz o upsert e grava a trilha, na mesma transação. Número verificado de outra pessoa dentro da
   * validade lança `WhatsAppPhoneTakenError` e nada é gravado.
   */
  readonly bindVerifiedWithAudit: (input: {
    readonly audit: WhatsAppPhoneAuditInput
    readonly phone: string
    readonly userId: string
    readonly verifiedAt: Date
  }) => Promise<void>
  /** Desfaz o vínculo e grava a trilha juntos; `false` quando não havia vínculo (e não há trilha). */
  readonly unbindWithAudit: (input: {
    readonly audit: WhatsAppPhoneAuditInput
    readonly userId: string
  }) => Promise<boolean>
  /** Casa pela chave sem o nono dígito: as duas grafias acham o mesmo dono. */
  readonly findVerifiedByPhone: (input: {
    readonly phone: string
  }) => Promise<VerifiedWhatsAppPhone | undefined>
  /** O nome de exibição da ficha; sem ficha, `undefined`. Nunca e-mail nem documento. */
  readonly findUserDisplayName: (input: { readonly userId: string }) => Promise<string | undefined>
  /** Número declarado e ainda sem verificação: só separa `unknown_phone` de `unverified_or_expired` no log. */
  readonly hasUnverifiedBindingByPhone: (input: { readonly phone: string }) => Promise<boolean>
  /** O telefone do cadastro da pessoa (ficha de identidade); vazio ou sem ficha, `undefined`. Só sugestão: não é verificado. */
  readonly findRegisteredPhone: (input: {
    readonly companyId: string
    readonly userId: string
  }) => Promise<string | undefined>
  readonly findByUserId: (input: {
    readonly userId: string
  }) => Promise<WhatsAppPhoneBinding | undefined>
  /** Upsert por usuário. Número verificado de outra pessoa lança `WhatsAppPhoneTakenError`. */
  readonly saveVerified: (input: {
    readonly phone: string
    readonly userId: string
    readonly verifiedAt: Date
  }) => Promise<void>
  readonly unbindByUserId: (input: { readonly userId: string }) => Promise<void>
  /** Fecha o pedido vivo anterior do usuário na empresa e abre o novo na mesma transação. */
  readonly openVerificationRequest: (input: OpenWhatsAppPhoneVerificationInput) => Promise<void>
  /**
   * Lista, e não um só: dois usuários da mesma empresa podem ter declarado o mesmo número, e quem
   * desempata é o código. Mais recente primeiro.
   */
  readonly findLiveRequestByCompanyAndPhone: (input: {
    readonly companyId: string
    readonly phone: string
  }) => Promise<readonly WhatsAppPhoneVerificationRequest[]>
  /** O pedido vivo da própria pessoa nesta empresa — no máximo um, por `openVerificationRequest`. */
  readonly findLiveRequestByUserId: (input: {
    readonly companyId: string
    readonly userId: string
  }) => Promise<WhatsAppPhoneVerificationRequest | undefined>
  readonly incrementAttempt: (input: {
    readonly companyId: string
    readonly requestId: string
  }) => Promise<void>
  readonly consumeRequest: (input: {
    readonly companyId: string
    readonly consumedAt: Date
    readonly requestId: string
  }) => Promise<void>
}
