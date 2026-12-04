/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, desc, eq, isNotNull, isNull, lt, ne, sql, type SQL } from 'drizzle-orm'

import {
  auditLogs,
  contractorContacts,
  identityUserProfiles,
  userWhatsAppPhones,
  whatsAppPhoneVerificationRequests,
  whatsappChannels,
} from '../../database/database.schema.js'
import { violatedUniqueConstraint } from '../../database/postgres-error.support.js'
import { maskPhone } from '../../logging/phone-mask.policy.js'
import type {
  CompleteWhatsAppPhoneVerificationInput,
  OpenWhatsAppPhoneVerificationInput,
  VerifiedWhatsAppPhone,
  WhatsAppPhoneAuditInput,
  WhatsAppPhoneBinding,
  WhatsAppPhoneRepositoryPort,
  WhatsAppPhoneVerificationRequest,
} from '../application/whatsapp-phone.port.js'
import { toWhatsAppPhoneKey } from '../domain/whatsapp-phone-key.policy.js'
import {
  WHATSAPP_PHONE_AUDIT,
  WHATSAPP_PHONE_VERIFICATION_MAX_ATTEMPTS,
  WHATSAPP_PHONE_VERIFICATION_VALIDITY_MS,
} from '../domain/whatsapp-phone-verification.constant.js'
import { WhatsAppPhoneTakenError } from '../domain/whatsapp-phone.error.js'

type WhatsAppPhoneDatabase = ReturnType<typeof createDrizzleProvider>['db']
type WhatsAppPhoneWriter = Pick<WhatsAppPhoneDatabase, 'insert'>

/** A trilha nunca leva o número cru (`security.md` §1): só a máscara, para quem lê reconhecer. */
function buildAuditRow(input: {
  readonly action: string
  readonly audit: WhatsAppPhoneAuditInput
  readonly phone: string
  readonly result: 'allowed' | 'denied'
  readonly userId: string
}) {
  return {
    action: input.action,
    actorUserId: input.audit.actorUserId,
    companyId: input.audit.companyId,
    correlationId: input.audit.correlationId,
    entityId: input.userId,
    entityType: WHATSAPP_PHONE_AUDIT.entityType,
    metadata: { phone: maskPhone(input.phone) },
    permission: WHATSAPP_PHONE_AUDIT.permission,
    result: input.result,
    targetId: input.userId,
    targetType: WHATSAPP_PHONE_AUDIT.targetType,
  }
}

/**
 * Spec 144 T005b M1: o chip reciclado. O vínculo de outra pessoa na mesma chave (as duas grafias do
 * nono dígito) que passou da validade deixa de ser credencial **antes** do upsert, na mesma
 * transação — senão o índice o contaria como dono para sempre e o novo dono nunca entraria.
 */
async function releaseExpiredBindings(
  writer: Pick<WhatsAppPhoneDatabase, 'insert' | 'update'>,
  input: CompleteWhatsAppPhoneVerificationInput,
): Promise<void> {
  const expiredBefore = new Date(
    input.verifiedAt.getTime() - WHATSAPP_PHONE_VERIFICATION_VALIDITY_MS,
  )
  const released = await writer
    .update(userWhatsAppPhones)
    .set({ updatedAt: input.verifiedAt, verifiedAt: null })
    .where(
      and(
        eq(userWhatsAppPhones.phoneKey, toWhatsAppPhoneKey(input.phone)),
        ne(userWhatsAppPhones.userId, input.userId),
        lt(userWhatsAppPhones.verifiedAt, expiredBefore),
      ),
    )
    .returning({ phone: userWhatsAppPhones.phone, userId: userWhatsAppPhones.userId })
  if (released.length === 0) return

  await writer.insert(auditLogs).values(
    released.map((row) =>
      buildAuditRow({
        action: WHATSAPP_PHONE_AUDIT.expiredReleased,
        audit: input.audit,
        phone: row.phone,
        result: 'allowed',
        userId: row.userId,
      }),
    ),
  )
}

async function upsertVerified(
  writer: WhatsAppPhoneWriter,
  input: { readonly phone: string; readonly userId: string; readonly verifiedAt: Date },
): Promise<void> {
  await writer
    .insert(userWhatsAppPhones)
    .values({ phone: input.phone, userId: input.userId, verifiedAt: input.verifiedAt })
    .onConflictDoUpdate({
      set: { phone: input.phone, updatedAt: new Date(), verifiedAt: input.verifiedAt },
      target: userWhatsAppPhones.userId,
    })
}

function translateTaken(error: unknown): unknown {
  return violatedUniqueConstraint(error) === VERIFIED_PHONE_UNIQUE
    ? new WhatsAppPhoneTakenError()
    : error
}

const VERIFIED_PHONE_UNIQUE = 'user_whatsapp_phones_phone_key_verified_unique'

const requests = whatsAppPhoneVerificationRequests

const REQUEST_COLUMNS = {
  attemptCount: requests.attemptCount,
  codeHash: requests.codeHash,
  companyId: requests.companyId,
  consumedAt: requests.consumedAt,
  expiresAt: requests.expiresAt,
  id: requests.id,
  phone: requests.phone,
  userId: requests.userId,
}

export function buildLiveRequestByUserFilters(input: {
  readonly companyId: string
  readonly userId: string
}): readonly SQL[] {
  return [
    eq(requests.companyId, input.companyId),
    eq(requests.userId, input.userId),
    isNull(requests.consumedAt),
  ]
}

export function buildLiveRequestByPhoneFilters(input: {
  readonly companyId: string
  readonly phone: string
}): readonly SQL[] {
  return [
    eq(requests.companyId, input.companyId),
    eq(requests.phone, input.phone),
    isNull(requests.consumedAt),
  ]
}

export function buildRequestWriteFilters(input: {
  readonly companyId: string
  readonly requestId: string
}): readonly SQL[] {
  return [
    eq(requests.companyId, input.companyId),
    eq(requests.id, input.requestId),
    isNull(requests.consumedAt),
  ]
}

export class DrizzleWhatsAppPhoneRepository implements WhatsAppPhoneRepositoryPort {
  public constructor(private readonly database: WhatsAppPhoneDatabase) {}

  public async findVerifiedByPhone(input: {
    readonly phone: string
  }): Promise<VerifiedWhatsAppPhone | undefined> {
    const [row] = await this.database
      .select({ userId: userWhatsAppPhones.userId, verifiedAt: userWhatsAppPhones.verifiedAt })
      .from(userWhatsAppPhones)
      .where(
        and(
          eq(userWhatsAppPhones.phoneKey, toWhatsAppPhoneKey(input.phone)),
          isNotNull(userWhatsAppPhones.verifiedAt),
        ),
      )
      .limit(1)

    if (row?.verifiedAt === undefined || row.verifiedAt === null) return undefined
    return { userId: row.userId, verifiedAt: row.verifiedAt }
  }

  public async findUserDisplayName(input: {
    readonly userId: string
  }): Promise<string | undefined> {
    const [row] = await this.database
      .select({ name: identityUserProfiles.name })
      .from(identityUserProfiles)
      .where(eq(identityUserProfiles.userId, input.userId))
      .limit(1)

    return row?.name
  }

  public async hasUnverifiedBindingByPhone(input: { readonly phone: string }): Promise<boolean> {
    const [row] = await this.database
      .select({ userId: userWhatsAppPhones.userId })
      .from(userWhatsAppPhones)
      .where(and(eq(userWhatsAppPhones.phone, input.phone), isNull(userWhatsAppPhones.verifiedAt)))
      .limit(1)

    return row !== undefined
  }

  /**
   * Telefone do cadastro: a ficha de identidade e, sem ele, o do contato do contratante com o mesmo
   * e-mail (quem entra no portal costuma ter o número só na ficha do contato).
   */
  public async findRegisteredPhone(input: {
    readonly companyId: string
    readonly userId: string
  }): Promise<string | undefined> {
    const [profile] = await this.database
      .select({
        contactAddress: identityUserProfiles.contactAddress,
        email: identityUserProfiles.email,
        phone: identityUserProfiles.phone,
      })
      .from(identityUserProfiles)
      .where(eq(identityUserProfiles.userId, input.userId))
      .limit(1)
    if (profile === undefined) return undefined
    const own = profile.phone.trim()
    if (own !== '') return own

    const email = (profile.email.trim() || profile.contactAddress.trim()).toLowerCase()
    if (email === '') return undefined
    const [contact] = await this.database
      .select({ phone: contractorContacts.phone })
      .from(contractorContacts)
      .where(
        and(
          eq(contractorContacts.companyId, input.companyId),
          sql`lower(${contractorContacts.email}) = ${email}`,
          isNotNull(contractorContacts.phone),
        ),
      )
      .orderBy(desc(contractorContacts.updatedAt))
      .limit(1)
    return contact?.phone ?? undefined
  }

  public async findByUserId(input: {
    readonly userId: string
  }): Promise<WhatsAppPhoneBinding | undefined> {
    const [row] = await this.database
      .select({
        phone: userWhatsAppPhones.phone,
        userId: userWhatsAppPhones.userId,
        verifiedAt: userWhatsAppPhones.verifiedAt,
      })
      .from(userWhatsAppPhones)
      .where(eq(userWhatsAppPhones.userId, input.userId))
      .limit(1)

    return row === undefined ? undefined : { ...row, verifiedAt: row.verifiedAt ?? undefined }
  }

  /** Quem decide a colisão é o índice parcial, não uma leitura antes: entre as duas cabe outra escrita. */
  public async saveVerified(input: {
    readonly phone: string
    readonly userId: string
    readonly verifiedAt: Date
  }): Promise<void> {
    try {
      await upsertVerified(this.database, input)
    } catch (error) {
      throw translateTaken(error)
    }
  }

  public async unbindByUserId(input: { readonly userId: string }): Promise<void> {
    await this.database
      .delete(userWhatsAppPhones)
      .where(eq(userWhatsAppPhones.userId, input.userId))
  }

  public async findCompanyNumber(input: {
    readonly companyId: string
  }): Promise<string | undefined> {
    const [row] = await this.database
      .select({ displayPhoneNumber: whatsappChannels.displayPhoneNumber })
      .from(whatsappChannels)
      .where(
        and(eq(whatsappChannels.companyId, input.companyId), eq(whatsappChannels.status, 'active')),
      )
      .limit(1)

    return row === undefined || row.displayPhoneNumber === '' ? undefined : row.displayPhoneNumber
  }

  /** Fechar primeiro: se outra mensagem já fechou o pedido, nada é gravado (`stale`). */
  public async completeVerification(
    input: CompleteWhatsAppPhoneVerificationInput,
  ): Promise<'stale' | 'verified'> {
    try {
      return await this.database.transaction(async (transaction) => {
        const [closed] = await transaction
          .update(requests)
          .set({ consumedAt: input.verifiedAt })
          .where(
            and(
              ...buildRequestWriteFilters({
                companyId: input.audit.companyId,
                requestId: input.requestId,
              }),
            ),
          )
          .returning({ id: requests.id })
        if (closed === undefined) return 'stale'

        await releaseExpiredBindings(transaction, input)
        await upsertVerified(transaction, input)
        await transaction
          .insert(auditLogs)
          .values(
            buildAuditRow({ ...input, action: WHATSAPP_PHONE_AUDIT.verified, result: 'allowed' }),
          )
        return 'verified'
      })
    } catch (error) {
      throw translateTaken(error)
    }
  }

  public async bindVerifiedWithAudit(input: {
    readonly audit: WhatsAppPhoneAuditInput
    readonly phone: string
    readonly userId: string
    readonly verifiedAt: Date
  }): Promise<void> {
    try {
      await this.database.transaction(async (transaction) => {
        await releaseExpiredBindings(transaction, { ...input, requestId: '' })
        await upsertVerified(transaction, input)
        await transaction.insert(auditLogs).values(
          buildAuditRow({
            ...input,
            action: WHATSAPP_PHONE_AUDIT.boundByAdministrator,
            result: 'allowed',
          }),
        )
      })
    } catch (error) {
      throw translateTaken(error)
    }
  }

  public async closeRequestAfterCollision(
    input: CompleteWhatsAppPhoneVerificationInput,
  ): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction
        .update(requests)
        .set({ consumedAt: input.verifiedAt })
        .where(
          and(
            ...buildRequestWriteFilters({
              companyId: input.audit.companyId,
              requestId: input.requestId,
            }),
          ),
        )
      await transaction
        .insert(auditLogs)
        .values(
          buildAuditRow({ ...input, action: WHATSAPP_PHONE_AUDIT.collision, result: 'denied' }),
        )
    })
  }

  public async unbindWithAudit(input: {
    readonly audit: WhatsAppPhoneAuditInput
    readonly userId: string
  }): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      const [removed] = await transaction
        .delete(userWhatsAppPhones)
        .where(eq(userWhatsAppPhones.userId, input.userId))
        .returning({ phone: userWhatsAppPhones.phone })
      if (removed === undefined) return false

      await transaction.insert(auditLogs).values(
        buildAuditRow({
          action: WHATSAPP_PHONE_AUDIT.unbound,
          audit: input.audit,
          phone: removed.phone,
          result: 'allowed',
          userId: input.userId,
        }),
      )
      return true
    })
  }

  /** `consumed_at` aqui significa *fechado*: é a coluna que o índice de pedido vivo observa. */
  public async openVerificationRequest(input: OpenWhatsAppPhoneVerificationInput): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction
        .update(requests)
        .set({ consumedAt: new Date() })
        .where(and(...buildLiveRequestByUserFilters(input)))

      await transaction.insert(requests).values({
        codeHash: input.codeHash,
        companyId: input.companyId,
        expiresAt: input.expiresAt,
        id: input.id,
        phone: input.phone,
        userId: input.userId,
      })
    })
  }

  public async findLiveRequestByCompanyAndPhone(input: {
    readonly companyId: string
    readonly phone: string
  }): Promise<readonly WhatsAppPhoneVerificationRequest[]> {
    const rows = await this.database
      .select(REQUEST_COLUMNS)
      .from(requests)
      .where(and(...buildLiveRequestByPhoneFilters(input)))
      .orderBy(desc(requests.createdAt))

    return rows.map((row) => ({ ...row, consumedAt: row.consumedAt ?? undefined }))
  }

  public async findLiveRequestByUserId(input: {
    readonly companyId: string
    readonly userId: string
  }): Promise<WhatsAppPhoneVerificationRequest | undefined> {
    const [row] = await this.database
      .select(REQUEST_COLUMNS)
      .from(requests)
      .where(and(...buildLiveRequestByUserFilters(input)))
      .orderBy(desc(requests.createdAt))
      .limit(1)

    return row === undefined ? undefined : { ...row, consumedAt: row.consumedAt ?? undefined }
  }

  /** O teto vai no `WHERE` para o contador nunca passar do limite que o CHECK conhece. */
  public async incrementAttempt(input: {
    readonly companyId: string
    readonly requestId: string
  }): Promise<void> {
    await this.database
      .update(requests)
      .set({ attemptCount: sql`${requests.attemptCount} + 1` })
      .where(
        and(
          ...buildRequestWriteFilters(input),
          sql`${requests.attemptCount} < ${WHATSAPP_PHONE_VERIFICATION_MAX_ATTEMPTS}`,
        ),
      )
  }

  public async consumeRequest(input: {
    readonly companyId: string
    readonly consumedAt: Date
    readonly requestId: string
  }): Promise<void> {
    await this.database
      .update(requests)
      .set({ consumedAt: input.consumedAt })
      .where(and(...buildRequestWriteFilters(input)))
  }
}
