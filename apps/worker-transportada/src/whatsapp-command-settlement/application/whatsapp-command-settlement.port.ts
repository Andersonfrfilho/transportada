/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type {
  WhatsAppCommandDocumentOutcome,
  WhatsAppCommandSettlementVerdict,
} from '../domain/whatsapp-command-settlement.policy.js'

/** Um pedido em trabalho, com o estado de cada documento dele já classificado. */
export type SettlementCandidate = Readonly<{
  actorUserId: string
  companyId: string
  confirmedAt: Date | undefined
  documents: readonly WhatsAppCommandDocumentOutcome[]
  id: string
  status: string
}>

/**
 * Cross-tenant por natureza — a rotina varre a instalação —, mas toda junção leva a empresa, e cada
 * pedido volta com a dele: é ela que vai no `x-company-id` da chamada à API.
 */
export type SettlementCandidateSourcePort = Readonly<{
  /** `now` deixa de fora o pedido que a API pôs em recuo depois de um erro (T020). */
  listCandidates(input: {
    readonly limit: number
    readonly now: Date
    readonly stuckConfirmingBefore: Date
  }): Promise<readonly SettlementCandidate[]>
  /** Spec 355 T4.4: empresas com ao menos uma oferta de fatura `offered` já vencida em `now`. */
  listCompaniesWithExpiredOffers(input: {
    readonly limit: number
    readonly now: Date
  }): Promise<readonly string[]>
}>

/**
 * Spec 355 T4.2b: para onde vai o resumo. `actor_meta` é o canal de sempre (chat Meta de quem confirmou); `{ group }` é o
 * `@g.us` do escritório (Evolution); `none` é nada. Ausente (API antiga) vale `actor_meta`.
 */
export type SettlementDelivery = 'actor_meta' | 'none' | Readonly<{ group: string }>

export type SettlementApiResult = Readonly<{
  delivery?: SettlementDelivery
  /** O texto do grupo; a marcação do solicitante (`mentionRequester`) o worker ainda não sabe fazer. */
  groupMessage?: Readonly<{ mentionRequester: boolean; text: string }> | undefined
  message: string | undefined
  outcome: string
}>

export type WhatsAppCommandSettlementApiPort = Readonly<{
  /** Spec 355 T4.4: a API expira as ofertas vencidas da empresa (UPDATE condicional, repetível) e devolve quantas. */
  expireBillingOffers(input: { readonly companyId: string }): Promise<{ readonly expired: number }>
  settle(input: {
    readonly companyId: string
    readonly hint: WhatsAppCommandSettlementVerdict
    readonly requestId: string
  }): Promise<SettlementApiResult>
}>

/**
 * O número vinculado e verificado de quem confirmou; `undefined` quando ele se desvinculou ou a
 * verificação é anterior a `verifiedSince` (T014b: chip reciclado não recebe o resumo).
 */
export type SettlementRecipientPort = Readonly<{
  findVerifiedPhone(input: {
    readonly userId: string
    readonly verifiedSince: Date
  }): Promise<string | undefined>
}>

/** Texto livre, sem template: só entrega dentro da janela de 24 h da Meta. */
export type SettlementSummarySenderPort = Readonly<{
  sendText(input: {
    readonly body: string
    readonly companyId: string
    readonly to: string
  }): Promise<void>
}>

/** Spec 355 T4.2b: o sender Evolution do grupo, com o pacer da 289; `number` é o `@g.us`. */
export type SettlementGroupSenderPort = Readonly<{
  sendText(input: {
    readonly body: string
    readonly companyId: string
    readonly number: string
  }): Promise<unknown>
}>
