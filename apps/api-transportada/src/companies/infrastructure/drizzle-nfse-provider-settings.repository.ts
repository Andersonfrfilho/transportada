/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * O provedor mora em `company_fiscal_profiles.nfse_provider` (spec 345). Toda instrução é filtrada pelo
 * tenant do contexto e os horários são do banco.
 */
import { and, count, desc, eq, gt, isNull, sql } from 'drizzle-orm'

import { companyFiscalProfiles } from '../../database/company-fiscal-profile.schema.js'
import { digitalCertificates } from '../../database/digital-certificate.schema.js'
import { auditLogs } from '../../database/fiscal-operation.schema.js'
import { nfseEmissionProfiles, type NfseIssuanceProvider } from '../../database/nfse.schema.js'
import { NfseCertificateMissingError } from '../../nfse-invoices/domain/nfse-issuance.error.js'
import type {
  NfseProviderSettings,
  NfseProviderSettingsPort,
  SaveNfseProviderSettingsParams,
} from '../application/nfse-provider-settings.port.js'
import {
  NFSE_PROVIDER_AUDIT_PERMISSION,
  NFSE_PROVIDER_AUDIT_TARGET_TYPE,
  NFSE_PROVIDER_CHANGED_ACTION,
} from '../domain/nfse-provider-settings.constant.js'

import { CompanyFiscalProfileMissingError } from '../domain/company-settings.error.js'
import { acquireNfseProviderLock } from './drizzle-company-settings.support.js'
import type {
  CompanySettingsDatabase,
  CompanySettingsQueryable,
  CompanySettingsTransaction,
} from './drizzle-company-settings.types.js'

const CERTIFICATE_PURPOSE = 'cte'
const ACTIVE = 'active'

export class DrizzleNfseProviderSettingsRepository implements NfseProviderSettingsPort {
  public constructor(private readonly database: CompanySettingsDatabase) {}

  public async find(params: { readonly companyId: string }): Promise<NfseProviderSettings> {
    return read(this.database, params.companyId)
  }

  public async save(params: SaveNfseProviderSettingsParams): Promise<NfseProviderSettings> {
    return this.database.transaction(async (transaction) => {
      await acquireNfseProviderLock(transaction, params.companyId)
      const before = await read(transaction, params.companyId)
      if (before.provider === params.provider) return before

      /** Virar para o nacional sem certificado válido deixaria toda emissão parada: recusa antes de gravar. */
      if (params.provider === 'nacional' && !before.certificate.ready) {
        throw new NfseCertificateMissingError()
      }
      await transaction
        .update(companyFiscalProfiles)
        .set({ nfseProvider: params.provider, updatedAt: sql`now()` })
        .where(eq(companyFiscalProfiles.companyId, params.companyId))
      await appendAudit(transaction, {
        actor: params,
        after: params.provider,
        before: before.provider,
      })

      return read(transaction, params.companyId)
    })
  }
}

async function read(
  database: CompanySettingsQueryable,
  companyId: string,
): Promise<NfseProviderSettings> {
  const [profile] = await database
    .select({
      environment: companyFiscalProfiles.environment,
      provider: companyFiscalProfiles.nfseProvider,
    })
    .from(companyFiscalProfiles)
    .where(eq(companyFiscalProfiles.companyId, companyId))
    .limit(1)
  if (profile === undefined) throw new CompanyFiscalProfileMissingError()

  const [certificate] = await database
    .select({ expiresAt: digitalCertificates.expiresAt })
    .from(digitalCertificates)
    .where(
      and(
        eq(digitalCertificates.companyId, companyId),
        eq(digitalCertificates.purpose, CERTIFICATE_PURPOSE),
        eq(digitalCertificates.status, ACTIVE),
        gt(digitalCertificates.expiresAt, sql`now()`),
      ),
    )
    .orderBy(desc(digitalCertificates.expiresAt))
    .limit(1)

  const [active] = await database
    .select({ value: count() })
    .from(nfseEmissionProfiles)
    .where(
      and(eq(nfseEmissionProfiles.companyId, companyId), eq(nfseEmissionProfiles.status, ACTIVE)),
    )
  const [withoutCode] = await database
    .select({ value: count() })
    .from(nfseEmissionProfiles)
    .where(
      and(
        eq(nfseEmissionProfiles.companyId, companyId),
        eq(nfseEmissionProfiles.status, ACTIVE),
        isNull(nfseEmissionProfiles.nationalTaxationCode),
      ),
    )
  const [lastChange] = await database
    .select({ at: auditLogs.createdAt })
    .from(auditLogs)
    .where(
      and(eq(auditLogs.companyId, companyId), eq(auditLogs.action, NFSE_PROVIDER_CHANGED_ACTION)),
    )
    .orderBy(desc(auditLogs.createdAt))
    .limit(1)

  return {
    certificate: { expiresAt: certificate?.expiresAt ?? null, ready: certificate !== undefined },
    fiscalEnvironment: profile.environment,
    profiles: { active: active?.value ?? 0, withoutNationalTaxation: withoutCode?.value ?? 0 },
    provider: profile.provider as NfseIssuanceProvider,
    updatedAt: lastChange?.at ?? null,
  }
}

/** Ator, empresa, valor antes e depois, IP e correlação. */
async function appendAudit(
  transaction: CompanySettingsTransaction,
  params: {
    readonly actor: SaveNfseProviderSettingsParams
    readonly after: NfseIssuanceProvider
    readonly before: NfseIssuanceProvider
  },
): Promise<void> {
  await transaction.insert(auditLogs).values({
    action: NFSE_PROVIDER_CHANGED_ACTION,
    actorUserId: params.actor.userId,
    afterSnapshot: { provider: params.after },
    beforeSnapshot: { provider: params.before },
    companyId: params.actor.companyId,
    correlationId: params.actor.correlationId,
    entityId: params.actor.companyId,
    entityType: NFSE_PROVIDER_AUDIT_TARGET_TYPE,
    metadata: { ipAddress: params.actor.ipAddress },
    permission: NFSE_PROVIDER_AUDIT_PERMISSION,
    targetId: params.actor.companyId,
    targetType: NFSE_PROVIDER_AUDIT_TARGET_TYPE,
  })
}
