/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, desc, eq, gt, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm'

import {
  userCompanyMemberships,
  WHATSAPP_COMMAND_DOCUMENT_KINDS,
  whatsAppCommandDocuments,
  whatsAppCommandRequests,
} from '../../database/database.schema.js'
import { auditLogs } from '../../database/fiscal-operation.schema.js'
import { violatedUniqueConstraint } from '../../database/postgres-error.support.js'
import { inList } from '../../database/schema-check.constant.js'
import type { WhatsAppCommandSettlementCode } from '../../database/whatsapp-command.schema.js'
import type {
  AbandonWhatsAppCommandSettlementInput,
  ClaimWhatsAppCommandInput,
  DeferWhatsAppCommandSettlementInput,
  CreateWhatsAppCommandPreviewInput,
  MarkWhatsAppCommandJournalStepInput,
  RecordWhatsAppCommandJournalStepInput,
  WhatsAppCommandOrigin,
  WhatsAppCommandJournalStep,
  WhatsAppCommandRepositoryPort,
  WhatsAppCommandRequest,
  WhatsAppCommandSettlementOutcome,
  WhatsAppCommandSettlingStatus,
} from '../application/whatsapp-command.port.js'
import { OfficeShortCodeExhaustedError } from '../domain/office-short-code.error.js'
import { generateOfficeShortCodeFromCrypto } from '../domain/office-short-code.policy.js'
import { WHATSAPP_COMMAND_SETTLEMENT_AUDIT } from '../domain/whatsapp-command-settlement-retry.policy.js'

type WhatsAppCommandDatabase = ReturnType<typeof createDrizzleProvider>['db']
type WhatsAppCommandTransaction = Parameters<
  Parameters<WhatsAppCommandDatabase['transaction']>[0]
>[0]

/** O índice único parcial do código curto (T1.2): é o único `23505` que se repete com outro código. */
const OPEN_SHORT_CODE_INDEX = 'whatsapp_command_requests_open_short_code_idx'
const SHORT_CODE_MAX_ATTEMPTS = 5

const requests = whatsAppCommandRequests
const documents = whatsAppCommandDocuments

/** Os passos nascem na mesma transação, com o mesmo `created_at`: desempata a ordem de execução. */
const JOURNAL_KIND_ORDER = sql`array_position(array[${sql.raw(inList(WHATSAPP_COMMAND_DOCUMENT_KINDS))}]::text[], ${documents.documentKind})`

type RequestRow = typeof requests.$inferSelect
type DocumentRow = typeof documents.$inferSelect

export function buildRequestFilters(input: {
  readonly companyId: string
  readonly id: string
}): readonly SQL[] {
  return [eq(requests.companyId, input.companyId), eq(requests.id, input.id)]
}

export function buildClaimFilters(input: {
  readonly companyId: string
  readonly id: string
  readonly now: Date
  readonly previewSha256: string
}): readonly SQL[] {
  return [
    ...buildRequestFilters(input),
    eq(requests.status, 'previewed'),
    eq(requests.previewSha256, input.previewSha256),
    gt(requests.expiresAt, input.now),
  ]
}

export function buildJournalFilters(input: {
  readonly companyId: string
  readonly requestId: string
}): readonly SQL[] {
  return [eq(documents.companyId, input.companyId), eq(documents.requestId, input.requestId)]
}

export function buildJournalStepFilters(input: {
  readonly companyId: string
  readonly id: string
}): readonly SQL[] {
  return [eq(documents.companyId, input.companyId), eq(documents.id, input.id)]
}

export function buildSettlementFilters(input: {
  readonly companyId: string
  readonly stuckConfirmingBefore: Date
}): readonly SQL[] {
  return [
    eq(requests.companyId, input.companyId),
    or(
      eq(requests.status, 'dispatched'),
      and(eq(requests.status, 'confirming'), lt(requests.confirmedAt, input.stuckConfirmingBefore)),
    ) as SQL,
  ]
}

function toRequest(row: RequestRow): WhatsAppCommandRequest {
  return {
    actorUserId: row.actorUserId,
    billingOfferExpiresAt: row.billingOfferExpiresAt ?? undefined,
    billingOfferStatus: row.billingOfferStatus ?? undefined,
    channel: row.channel,
    classification: row.classification,
    companyId: row.companyId,
    confirmedAt: row.confirmedAt ?? undefined,
    dueDate: row.dueDate ?? undefined,
    expiresAt: row.expiresAt,
    groupingMode: row.groupingMode ?? undefined,
    groupJid: row.groupJid ?? undefined,
    id: row.id,
    kind: row.kind,
    lastErrorCode: row.lastErrorCode ?? undefined,
    membershipId: row.membershipId,
    period: row.period ?? undefined,
    previewSha256: row.previewSha256,
    requesterPhone: row.requesterPhone ?? undefined,
    selection: row.selection,
    settledAt: row.settledAt ?? undefined,
    settlementAttempts: row.settlementAttempts,
    settlementOutcome: row.settlementOutcome ?? undefined,
    shortCode: row.shortCode ?? undefined,
    status: row.status,
  }
}

function toJournalStep(row: DocumentRow): WhatsAppCommandJournalStep {
  return {
    documentId: row.documentId ?? undefined,
    documentKind: row.documentKind,
    groupKey: row.groupKey,
    id: row.id,
    idempotencyKey: row.idempotencyKey,
    lastErrorCode: row.lastErrorCode ?? undefined,
    requestId: row.requestId,
    status: row.status,
  }
}

function toPreviewValues(input: CreateWhatsAppCommandPreviewInput, membershipId: string) {
  return {
    actorUserId: input.actorUserId,
    classification: input.classification,
    companyId: input.companyId,
    dueDate: input.dueDate ?? null,
    expiresAt: input.expiresAt,
    groupingMode: input.groupingMode ?? null,
    id: input.id,
    kind: input.kind,
    membershipId,
    period: input.period ?? null,
    previewSha256: input.previewSha256,
    selection: input.selection,
  }
}

export class DrizzleWhatsAppCommandRepository implements WhatsAppCommandRepositoryPort {
  private readonly generateShortCode: () => string

  public constructor(
    private readonly database: WhatsAppCommandDatabase,
    options: Readonly<{ generateShortCode?: () => string }> = {},
  ) {
    this.generateShortCode = options.generateShortCode ?? generateOfficeShortCodeFromCrypto
  }

  public async createPreview(
    input: CreateWhatsAppCommandPreviewInput,
  ): Promise<WhatsAppCommandRequest | undefined> {
    const [membership] = await this.database
      .select({ id: userCompanyMemberships.id })
      .from(userCompanyMemberships)
      .where(
        and(
          eq(userCompanyMemberships.companyId, input.companyId),
          eq(userCompanyMemberships.userId, input.actorUserId),
        ),
      )
      .limit(1)
    if (membership === undefined) return undefined

    if (input.origin !== undefined) {
      return this.createOfficePreview(input, input.origin, membership.id)
    }
    const [row] = await this.database
      .insert(requests)
      .values(toPreviewValues(input, membership.id))
      .returning()
    return row === undefined ? undefined : toRequest(row)
  }

  /**
   * Spec 355: uma prévia aberta por pessoa e grupo. Tudo na mesma transação: o lock serializa os comandos da pessoa,
   * o `UPDATE` expira a anterior e o `INSERT` grava a nova com o código curto. Colisão do código volta a sortear
   * dentro de um savepoint (um `23505` sem ele aborta a transação inteira); esgotadas as tentativas, tudo desfaz.
   */
  private async createOfficePreview(
    input: CreateWhatsAppCommandPreviewInput,
    origin: WhatsAppCommandOrigin,
    membershipId: string,
  ): Promise<WhatsAppCommandRequest | undefined> {
    return this.database.transaction(async (transaction) => {
      const lockKey = `office-preview:${[input.companyId, origin.groupJid, origin.requesterPhone].join('|')}`
      await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`)
      await transaction
        .update(requests)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(
          and(
            eq(requests.companyId, input.companyId),
            eq(requests.channel, origin.channel),
            eq(requests.groupJid, origin.groupJid),
            eq(requests.requesterPhone, origin.requesterPhone),
            eq(requests.status, 'previewed'),
          ),
        )
      for (let attempt = 0; attempt < SHORT_CODE_MAX_ATTEMPTS; attempt += 1) {
        const row = await this.insertOfficePreview(transaction, {
          input,
          membershipId,
          origin,
          shortCode: this.generateShortCode(),
        })
        if (row !== 'collision') return row === undefined ? undefined : toRequest(row)
      }
      throw new OfficeShortCodeExhaustedError()
    })
  }

  private async insertOfficePreview(
    transaction: WhatsAppCommandTransaction,
    params: {
      readonly input: CreateWhatsAppCommandPreviewInput
      readonly membershipId: string
      readonly origin: WhatsAppCommandOrigin
      readonly shortCode: string
    },
  ): Promise<RequestRow | 'collision' | undefined> {
    try {
      return await transaction.transaction(async (savepoint) => {
        const [row] = await savepoint
          .insert(requests)
          .values({
            ...toPreviewValues(params.input, params.membershipId),
            channel: params.origin.channel,
            groupJid: params.origin.groupJid,
            requesterPhone: params.origin.requesterPhone,
            shortCode: params.shortCode,
          })
          .returning()
        return row
      })
    } catch (error) {
      if (violatedUniqueConstraint(error) === OPEN_SHORT_CODE_INDEX) return 'collision'
      throw error
    }
  }

  public async findByShortCode(input: {
    readonly code: string
    readonly companyId: string
    readonly groupJid: string
  }): Promise<WhatsAppCommandRequest | undefined> {
    const [row] = await this.database
      .select()
      .from(requests)
      .where(
        and(
          eq(requests.companyId, input.companyId),
          eq(requests.groupJid, input.groupJid),
          eq(requests.shortCode, input.code),
        ),
      )
      .orderBy(desc(requests.createdAt), desc(requests.id))
      .limit(1)
    return row === undefined ? undefined : toRequest(row)
  }

  public async findOpenOfficeRequestByRequester(input: {
    readonly companyId: string
    readonly groupJid: string
    readonly now: Date
    readonly phone: string
  }): Promise<WhatsAppCommandRequest | undefined> {
    const [row] = await this.database
      .select()
      .from(requests)
      .where(
        and(
          eq(requests.companyId, input.companyId),
          eq(requests.channel, 'evolution_group'),
          eq(requests.groupJid, input.groupJid),
          eq(requests.requesterPhone, input.phone),
          or(
            and(eq(requests.status, 'previewed'), gt(requests.expiresAt, input.now)),
            and(
              eq(requests.billingOfferStatus, 'offered'),
              gt(requests.billingOfferExpiresAt, input.now),
            ),
          ),
        ),
      )
      .orderBy(desc(requests.createdAt), desc(requests.id))
      .limit(1)
    return row === undefined ? undefined : toRequest(row)
  }

  public async cancelOfficePreview(input: {
    readonly code?: string
    readonly companyId: string
    readonly groupJid: string
    readonly now: Date
    readonly phone: string
  }): Promise<boolean> {
    const cancelled = await this.database
      .update(requests)
      .set({ status: 'expired', updatedAt: input.now })
      .where(
        and(
          eq(requests.companyId, input.companyId),
          eq(requests.channel, 'evolution_group'),
          eq(requests.groupJid, input.groupJid),
          eq(requests.requesterPhone, input.phone),
          eq(requests.status, 'previewed'),
          gt(requests.expiresAt, input.now),
          ...(input.code === undefined ? [] : [eq(requests.shortCode, input.code)]),
        ),
      )
      .returning({ id: requests.id })
    return cancelled.length > 0
  }

  public async acceptBillingOffer(input: {
    readonly companyId: string
    readonly dueDate: string
    readonly groupJid: string
    readonly id: string
    readonly now: Date
    readonly phone: string
  }): Promise<boolean> {
    const accepted = await this.database
      .update(requests)
      .set({ billingOfferStatus: 'accepted', dueDate: input.dueDate, updatedAt: input.now })
      .where(
        and(
          eq(requests.companyId, input.companyId),
          eq(requests.id, input.id),
          eq(requests.channel, 'evolution_group'),
          eq(requests.groupJid, input.groupJid),
          eq(requests.requesterPhone, input.phone),
          eq(requests.billingOfferStatus, 'offered'),
          gt(requests.billingOfferExpiresAt, input.now),
          isNull(requests.dueDate),
        ),
      )
      .returning({ id: requests.id })
    return accepted.length > 0
  }

  public async expireBillingOffers(input: {
    readonly companyId: string
    readonly now: Date
  }): Promise<number> {
    const expired = await this.database
      .update(requests)
      .set({ billingOfferStatus: 'expired', updatedAt: input.now })
      .where(
        and(
          eq(requests.companyId, input.companyId),
          eq(requests.billingOfferStatus, 'offered'),
          lt(requests.billingOfferExpiresAt, input.now),
        ),
      )
      .returning({ id: requests.id })
    return expired.length
  }

  public async findById(input: {
    readonly companyId: string
    readonly id: string
  }): Promise<WhatsAppCommandRequest | undefined> {
    const [row] = await this.database
      .select()
      .from(requests)
      .where(and(...buildRequestFilters(input)))
      .limit(1)
    return row === undefined ? undefined : toRequest(row)
  }

  /** Quem decide o vencedor é o `WHERE status = 'previewed'` do `UPDATE`, não uma leitura antes dele. */
  public async claimForConfirmation(
    input: ClaimWhatsAppCommandInput,
  ): Promise<WhatsAppCommandRequest | undefined> {
    return this.database.transaction(async (transaction) => {
      const [claimed] = await transaction
        .update(requests)
        .set({ confirmedAt: input.now, status: 'confirming', updatedAt: input.now })
        .where(and(...buildClaimFilters(input)))
        .returning()
      if (claimed === undefined) return undefined

      if (input.steps.length > 0) {
        await transaction.insert(documents).values(
          input.steps.map((step) => ({
            companyId: input.companyId,
            documentKind: step.documentKind,
            groupKey: step.groupKey,
            idempotencyKey: step.idempotencyKey,
            requestId: claimed.id,
          })),
        )
      }
      return toRequest(claimed)
    })
  }

  public async markSuperseded(input: {
    readonly companyId: string
    readonly id: string
  }): Promise<boolean> {
    return this.transitionFromPreviewed(input, [])
  }

  public async markExpired(input: {
    readonly companyId: string
    readonly id: string
    readonly now: Date
  }): Promise<boolean> {
    return this.transitionFromPreviewed(input, [lte(requests.expiresAt, input.now)], 'expired')
  }

  public async listJournal(input: {
    readonly companyId: string
    readonly requestId: string
  }): Promise<readonly WhatsAppCommandJournalStep[]> {
    const rows = await this.database
      .select()
      .from(documents)
      .where(and(...buildJournalFilters(input)))
      .orderBy(asc(documents.createdAt), JOURNAL_KIND_ORDER, asc(documents.groupKey))
    return rows.map(toJournalStep)
  }

  public async markJournalStep(input: MarkWhatsAppCommandJournalStepInput): Promise<boolean> {
    const updated = await this.database
      .update(documents)
      .set({
        ...(input.documentId === undefined ? {} : { documentId: input.documentId }),
        lastErrorCode: input.errorCode ?? null,
        status: input.status,
        updatedAt: new Date(),
      })
      .where(and(...buildJournalStepFilters(input)))
      .returning({ id: documents.id })
    return updated.length > 0
  }

  public async markDispatched(input: {
    readonly companyId: string
    readonly id: string
  }): Promise<boolean> {
    const updated = await this.database
      .update(requests)
      .set({ status: 'dispatched', updatedAt: new Date() })
      .where(and(...buildRequestFilters(input), eq(requests.status, 'confirming')))
      .returning({ id: requests.id })
    return updated.length > 0
  }

  public async listForSettlement(input: {
    readonly companyId: string
    readonly stuckConfirmingBefore: Date
  }): Promise<readonly WhatsAppCommandRequest[]> {
    const rows = await this.database
      .select()
      .from(requests)
      .where(and(...buildSettlementFilters(input)))
      .orderBy(asc(requests.confirmedAt), asc(requests.id))
    return rows.map(toRequest)
  }

  /** Liquidar grava a fatura no diário; repetir depois de uma queda atualiza a mesma linha. */
  public async recordJournalStep(input: RecordWhatsAppCommandJournalStepInput): Promise<void> {
    const values = {
      documentId: input.documentId ?? null,
      lastErrorCode: input.errorCode ?? null,
      status: input.status,
    }
    await this.database
      .insert(documents)
      .values({
        ...values,
        companyId: input.companyId,
        documentKind: input.documentKind,
        groupKey: input.groupKey,
        idempotencyKey: input.idempotencyKey,
        requestId: input.requestId,
      })
      .onConflictDoUpdate({
        set: { ...values, updatedAt: new Date() },
        setWhere: eq(documents.companyId, input.companyId),
        target: [documents.requestId, documents.documentKind, documents.groupKey],
      })
  }

  /** `where status = <de onde sai>` torna a repetição da liquidação inofensiva. */
  public async markSettled(input: {
    readonly billingOffer?: Readonly<{ expiresAt: Date }>
    readonly companyId: string
    readonly fromStatus?: WhatsAppCommandSettlingStatus
    readonly id: string
    readonly now: Date
    readonly outcome: WhatsAppCommandSettlementOutcome
    readonly settlementOutcome: WhatsAppCommandSettlementCode
  }): Promise<boolean> {
    const updated = await this.database
      .update(requests)
      .set({
        ...(input.billingOffer === undefined
          ? {}
          : { billingOfferExpiresAt: input.billingOffer.expiresAt, billingOfferStatus: 'offered' }),
        nextSettlementAt: null,
        settledAt: input.now,
        settlementOutcome: input.settlementOutcome,
        status: input.outcome,
        updatedAt: input.now,
      })
      .where(
        and(...buildRequestFilters(input), eq(requests.status, input.fromStatus ?? 'dispatched')),
      )
      .returning({ id: requests.id })
    return updated.length > 0
  }

  /** A contagem anterior no `where` faz a batida que perdeu a corrida não sobrescrever a outra. */
  public async deferSettlement(input: DeferWhatsAppCommandSettlementInput): Promise<boolean> {
    const updated = await this.database
      .update(requests)
      .set({
        lastErrorCode: input.errorCode,
        nextSettlementAt: input.nextSettlementAt,
        settlementAttempts: input.attempts,
        updatedAt: input.now,
      })
      .where(
        and(
          ...buildRequestFilters(input),
          eq(requests.status, input.fromStatus),
          eq(requests.settlementAttempts, input.attempts - 1),
        ),
      )
      .returning({ id: requests.id })
    return updated.length > 0
  }

  /** O pedido nunca é apagado: encerra `settled_partial` e a trilha fica na mesma transação. */
  public async abandonSettlement(input: AbandonWhatsAppCommandSettlementInput): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      const [abandoned] = await transaction
        .update(requests)
        .set({
          lastErrorCode: input.errorCode,
          nextSettlementAt: null,
          settledAt: input.now,
          settlementAttempts: input.attempts,
          settlementOutcome: 'settlement_failed',
          status: 'settled_partial',
          updatedAt: input.now,
        })
        .where(and(...buildRequestFilters(input), eq(requests.status, input.fromStatus)))
        .returning({ id: requests.id })
      if (abandoned === undefined) return false

      await transaction.insert(auditLogs).values({
        action: WHATSAPP_COMMAND_SETTLEMENT_AUDIT.abandoned,
        actorUserId: input.actorUserId,
        companyId: input.companyId,
        correlationId: input.correlationId,
        entityId: input.id,
        entityType: WHATSAPP_COMMAND_SETTLEMENT_AUDIT.entityType,
        metadata: { attempts: input.attempts, fromStatus: input.fromStatus },
        permission: WHATSAPP_COMMAND_SETTLEMENT_AUDIT.permission,
        reason: input.errorCode,
        result: 'failed',
        targetId: input.id,
        targetType: WHATSAPP_COMMAND_SETTLEMENT_AUDIT.targetType,
      })
      return true
    })
  }

  private async transitionFromPreviewed(
    input: { readonly companyId: string; readonly id: string },
    extraFilters: readonly SQL[],
    status: 'expired' | 'superseded' = 'superseded',
  ): Promise<boolean> {
    const updated = await this.database
      .update(requests)
      .set({ status, updatedAt: new Date() })
      .where(and(...buildRequestFilters(input), eq(requests.status, 'previewed'), ...extraFilters))
      .returning({ id: requests.id })
    return updated.length > 0
  }
}
