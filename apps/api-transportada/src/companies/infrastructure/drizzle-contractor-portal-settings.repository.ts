/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { eq, sql } from 'drizzle-orm'

import { companyContractorPortalSettings } from '../../database/company-contractor-portal-settings.schema.js'
import { auditLogs } from '../../database/fiscal-operation.schema.js'
import {
  CONTRACTOR_PORTAL_SETTINGS_AUDIT_PERMISSION,
  CONTRACTOR_PORTAL_SETTINGS_AUDIT_TARGET_TYPE,
  CONTRACTOR_PORTAL_SETTINGS_CHANGED_ACTION,
  CONTRACTOR_PORTAL_SETTINGS_DEFAULT,
} from '../../shared/contractor-portal-settings.constant.js'
import type {
  ContractorPortalSettingsPort,
  ContractorPortalSettingsValues,
  ContractorPortalStoredSettings,
  SaveContractorPortalSettingsParams,
} from '../application/contractor-portal-settings.port.js'
import {
  COMPANY_SETTINGS_PERSISTENCE_FAILURE,
  CompanySettingsPersistenceError,
} from '../domain/company-settings-persistence.error.js'
import { acquireContractorPortalLock } from './drizzle-company-settings.support.js'
import type {
  CompanySettingsDatabase,
  CompanySettingsTransaction,
} from './drizzle-company-settings.types.js'

type SettingsRow = typeof companyContractorPortalSettings.$inferSelect

const DATABASE_NOW = sql`now()`

/** Uma linha por empresa; toda instrução é filtrada pelo tenant do contexto, e os horários são do banco. */
export class DrizzleContractorPortalSettingsRepository implements ContractorPortalSettingsPort {
  public constructor(private readonly database: CompanySettingsDatabase) {}

  public async find(params: {
    readonly companyId: string
  }): Promise<ContractorPortalStoredSettings> {
    const [row] = await this.database
      .select()
      .from(companyContractorPortalSettings)
      .where(eq(companyContractorPortalSettings.companyId, params.companyId))
      .limit(1)

    return toStoredSettings(row)
  }

  public async save(
    params: SaveContractorPortalSettingsParams,
  ): Promise<ContractorPortalStoredSettings> {
    return this.database.transaction(async (transaction) => {
      const previous = await lockRow(transaction, params.companyId)
      const before = toValues(previous)
      const after = toValues(params)
      if (isSameValues(before, after)) return toStoredSettings(previous)

      const [row] = await transaction
        .insert(companyContractorPortalSettings)
        .values({
          ...after,
          companyId: params.companyId,
          updatedAt: DATABASE_NOW,
          updatedByUserId: params.userId,
        })
        .onConflictDoUpdate({
          set: { ...after, updatedAt: DATABASE_NOW, updatedByUserId: params.userId },
          target: companyContractorPortalSettings.companyId,
        })
        .returning()

      if (row === undefined) {
        throw new CompanySettingsPersistenceError(
          COMPANY_SETTINGS_PERSISTENCE_FAILURE.contractorPortalNotPersisted,
        )
      }
      await appendAudit(transaction, { actor: params, after, before })

      return toStoredSettings(row)
    })
  }
}

/** `FOR UPDATE` não trava linha que ainda não existe: o lock por empresa serializa o primeiro PUT. */
async function lockRow(
  transaction: CompanySettingsTransaction,
  companyId: string,
): Promise<SettingsRow | undefined> {
  await acquireContractorPortalLock(transaction, companyId)

  return transaction
    .select()
    .from(companyContractorPortalSettings)
    .where(eq(companyContractorPortalSettings.companyId, companyId))
    .limit(1)
    .for('update')
    .then((rows) => rows[0])
}

type AuditParams = {
  readonly actor: SaveContractorPortalSettingsParams
  readonly after: ContractorPortalSettingsValues
  readonly before: ContractorPortalSettingsValues
}

/** Ator, empresa, valores antes e depois, IP e correlação. */
async function appendAudit(
  transaction: CompanySettingsTransaction,
  params: AuditParams,
): Promise<void> {
  await transaction.insert(auditLogs).values({
    action: CONTRACTOR_PORTAL_SETTINGS_CHANGED_ACTION,
    actorUserId: params.actor.userId,
    afterSnapshot: { ...params.after },
    beforeSnapshot: { ...params.before },
    companyId: params.actor.companyId,
    correlationId: params.actor.correlationId,
    entityId: params.actor.companyId,
    entityType: CONTRACTOR_PORTAL_SETTINGS_AUDIT_TARGET_TYPE,
    metadata: { ipAddress: params.actor.ipAddress },
    permission: CONTRACTOR_PORTAL_SETTINGS_AUDIT_PERMISSION,
    targetId: params.actor.companyId,
    targetType: CONTRACTOR_PORTAL_SETTINGS_AUDIT_TARGET_TYPE,
  })
}

function toValues(
  source: ContractorPortalSettingsValues | undefined,
): ContractorPortalSettingsValues {
  const values = source ?? CONTRACTOR_PORTAL_SETTINGS_DEFAULT

  return {
    assistantEnabled: values.assistantEnabled,
    coverageCitiesEnabled: values.coverageCitiesEnabled,
    inactiveRecipientDays: values.inactiveRecipientDays,
    recommendationsEnabled: values.recommendationsEnabled,
  }
}

function isSameValues(
  left: ContractorPortalSettingsValues,
  right: ContractorPortalSettingsValues,
): boolean {
  return (
    left.assistantEnabled === right.assistantEnabled &&
    left.coverageCitiesEnabled === right.coverageCitiesEnabled &&
    left.inactiveRecipientDays === right.inactiveRecipientDays &&
    left.recommendationsEnabled === right.recommendationsEnabled
  )
}

function toStoredSettings(row: SettingsRow | undefined): ContractorPortalStoredSettings {
  return { ...toValues(row), updatedAt: row?.updatedAt ?? null }
}
