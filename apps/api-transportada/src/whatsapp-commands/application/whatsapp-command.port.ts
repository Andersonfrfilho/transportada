/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CteEmissionGroupingMode } from '../../database/cte-emission-profile.schema.js'
import type {
  WhatsAppCommandBillingOfferStatus,
  WhatsAppCommandChannel,
  WhatsAppCommandClassificationEntry,
  WhatsAppCommandDocumentKind,
  WhatsAppCommandDocumentStatus,
  WhatsAppCommandKind,
  WhatsAppCommandSelection,
  WhatsAppCommandSettlementCode,
  WhatsAppCommandStatus,
} from '../../database/whatsapp-command.schema.js'

export type WhatsAppCommandRequest = Readonly<{
  actorUserId: string
  /** Spec 355: oferta de fatura do grupo do escritório; `undefined` em todo pedido da 144. */
  billingOfferExpiresAt: Date | undefined
  billingOfferStatus: WhatsAppCommandBillingOfferStatus | undefined
  channel: WhatsAppCommandChannel
  classification: readonly WhatsAppCommandClassificationEntry[]
  companyId: string
  confirmedAt: Date | undefined
  dueDate: string | undefined
  expiresAt: Date
  groupingMode: CteEmissionGroupingMode | undefined
  groupJid: string | undefined
  id: string
  kind: WhatsAppCommandKind
  lastErrorCode: string | undefined
  membershipId: string
  period: string | undefined
  previewSha256: string
  /** Dado pessoal (só dígitos com DDI): nunca vai para log, Sentry nem métrica. */
  requesterPhone: string | undefined
  selection: WhatsAppCommandSelection
  settledAt: Date | undefined
  settlementAttempts: number
  settlementOutcome: WhatsAppCommandSettlementCode | undefined
  shortCode: string | undefined
  status: WhatsAppCommandStatus
}>

export type WhatsAppCommandJournalStep = Readonly<{
  documentId: string | undefined
  documentKind: WhatsAppCommandDocumentKind
  groupKey: string
  id: string
  idempotencyKey: string
  lastErrorCode: string | undefined
  requestId: string
  status: WhatsAppCommandDocumentStatus
}>

/** Spec 355: de onde veio o pedido do grupo do escritório. A Meta não passa e segue `meta_direct`. */
export type WhatsAppCommandOrigin = Readonly<{
  channel: 'evolution_group'
  groupJid: string
  requesterPhone: string
}>

/** Sem `membershipId`: o repositório o resolve por `(companyId, actorUserId)`, que é o que o amarra ao ator. */
export type CreateWhatsAppCommandPreviewInput = Readonly<{
  actorUserId: string
  classification: readonly WhatsAppCommandClassificationEntry[]
  companyId: string
  dueDate?: string | undefined
  expiresAt: Date
  groupingMode?: CteEmissionGroupingMode | undefined
  id: string
  kind: WhatsAppCommandKind
  /** Com `origin` o repositório expira a prévia aberta da mesma pessoa no grupo e grava o código curto. */
  origin?: WhatsAppCommandOrigin | undefined
  period?: string | undefined
  previewSha256: string
  selection: WhatsAppCommandSelection
}>

export type WhatsAppCommandJournalStepInput = Readonly<{
  documentKind: WhatsAppCommandDocumentKind
  groupKey: string
  idempotencyKey: string
}>

export type ClaimWhatsAppCommandInput = Readonly<{
  companyId: string
  id: string
  now: Date
  previewSha256: string
  steps: readonly WhatsAppCommandJournalStepInput[]
}>

export type MarkWhatsAppCommandJournalStepInput = Readonly<{
  companyId: string
  documentId?: string | undefined
  errorCode?: string | undefined
  id: string
  status: WhatsAppCommandDocumentStatus
}>

export type WhatsAppCommandSettlementOutcome = Extract<
  WhatsAppCommandStatus,
  'settled' | 'settled_partial'
>

/** O passo que a liquidação acrescenta: a fatura de um tomador, com o id dela ou o código da recusa. */
export type RecordWhatsAppCommandJournalStepInput = Readonly<{
  companyId: string
  documentId?: string | undefined
  documentKind: WhatsAppCommandDocumentKind
  errorCode?: string | undefined
  groupKey: string
  idempotencyKey: string
  requestId: string
  status: WhatsAppCommandDocumentStatus
}>

type RequestReference = Readonly<{ companyId: string; id: string }>

/** Os dois estados que a liquidação toca: o `confirming` parado e o `dispatched`. */
export type WhatsAppCommandSettlingStatus = Extract<
  WhatsAppCommandStatus,
  'confirming' | 'dispatched'
>

/** T020 (B2): a tentativa que lançou erro fora do domínio, gravada por cima da anterior. */
export type DeferWhatsAppCommandSettlementInput = RequestReference &
  Readonly<{
    attempts: number
    errorCode: string
    fromStatus: WhatsAppCommandSettlingStatus
    nextSettlementAt: Date
    now: Date
  }>

/** T020 (B2): esgotadas as tentativas, o pedido encerra com trilha em nome de quem confirmou. */
export type AbandonWhatsAppCommandSettlementInput = RequestReference &
  Readonly<{
    actorUserId: string
    attempts: number
    correlationId: string
    errorCode: string
    fromStatus: WhatsAppCommandSettlingStatus
    now: Date
  }>

export type WhatsAppCommandRepositoryPort = Readonly<{
  /** `undefined` quando o ator não tem membership na empresa: não há pedido sem vínculo. */
  createPreview(
    input: CreateWhatsAppCommandPreviewInput,
  ): Promise<WhatsAppCommandRequest | undefined>
  findById(input: RequestReference): Promise<WhatsAppCommandRequest | undefined>
  /** O mais recente, de qualquer status, naquele grupo: o índice do código é por empresa, então o grupo filtra aqui. */
  findByShortCode(
    input: Readonly<{ code: string; companyId: string; groupJid: string }>,
  ): Promise<WhatsAppCommandRequest | undefined>
  /** `previewed` dentro do TTL, ou oferta de fatura `offered` dentro do prazo: o que faz alguém "dono" do pedido aberto. */
  findOpenOfficeRequestByRequester(
    input: Readonly<{ companyId: string; groupJid: string; now: Date; phone: string }>,
  ): Promise<WhatsAppCommandRequest | undefined>
  /**
   * `cancelar` do grupo do escritório: expira a prévia `previewed` (dentro do TTL) do PRÓPRIO telefone naquele grupo, só ela;
   * com `code`, só a daquele código. `false` quando não há nenhuma: nada de outra pessoa nem de outro estado é tocado.
   */
  cancelOfficePreview(
    input: Readonly<{
      code?: string
      companyId: string
      groupJid: string
      now: Date
      phone: string
    }>,
  ): Promise<boolean>
  /** Quem não pega a linha recebe `undefined` e responde com o estado atual; nada do diário é gravado. */
  claimForConfirmation(
    input: ClaimWhatsAppCommandInput,
  ): Promise<WhatsAppCommandRequest | undefined>
  /**
   * Spec 355 (`faturar`): UPDATE atômico `offered -> accepted` gravando `due_date`, só se a oferta ainda está `offered`, dentro do
   * prazo, sem vencimento, do mesmo telefone e grupo. `false` quando qualquer condição falhou (outro aceitou, venceu, outra pessoa).
   */
  acceptBillingOffer(
    input: Readonly<{
      companyId: string
      dueDate: string
      groupJid: string
      id: string
      now: Date
      phone: string
    }>,
  ): Promise<boolean>
  /**
   * Spec 355 T4.4: `offered -> expired` nas ofertas da empresa cujo prazo já passou (`billing_offer_expires_at < now`). UPDATE
   * condicional, então repetir devolve 0 e `accepted`/`expired` nunca mudam. Devolve quantas expiraram; não há mensagem.
   */
  expireBillingOffers(input: Readonly<{ companyId: string; now: Date }>): Promise<number>
  markSuperseded(input: RequestReference): Promise<boolean>
  markExpired(input: RequestReference & Readonly<{ now: Date }>): Promise<boolean>
  listJournal(
    input: Readonly<{ companyId: string; requestId: string }>,
  ): Promise<readonly WhatsAppCommandJournalStep[]>
  markJournalStep(input: MarkWhatsAppCommandJournalStepInput): Promise<boolean>
  /** Grava ou atualiza o passo pelo unique `(request_id, document_kind, group_key)`. */
  recordJournalStep(input: RecordWhatsAppCommandJournalStepInput): Promise<void>
  markDispatched(input: RequestReference): Promise<boolean>
  /** Os `dispatched` todos e os `confirming` que pararam antes de `stuckConfirmingBefore`. */
  listForSettlement(
    input: Readonly<{ companyId: string; stuckConfirmingBefore: Date }>,
  ): Promise<readonly WhatsAppCommandRequest[]>
  /** `fromStatus` ausente é `dispatched`; o `confirming` só encerra quando o ator é recusado (T020). */
  markSettled(
    input: RequestReference &
      Readonly<{
        /** Spec 355: a oferta de fatura do grupo, gravada no mesmo UPDATE (`offered` até `expiresAt`). */
        billingOffer?: Readonly<{ expiresAt: Date }>
        fromStatus?: WhatsAppCommandSettlingStatus
        now: Date
        outcome: WhatsAppCommandSettlementOutcome
        settlementOutcome: WhatsAppCommandSettlementCode
      }>,
  ): Promise<boolean>
  deferSettlement(input: DeferWhatsAppCommandSettlementInput): Promise<boolean>
  abandonSettlement(input: AbandonWhatsAppCommandSettlementInput): Promise<boolean>
}>
