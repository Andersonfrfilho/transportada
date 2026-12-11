/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T2.2: o grupo do escritório (`office_whatsapp_groups`). O cadastro toma a trava de identidade do grupo e
 * confere motorista e contratante na mesma transação do insert; o `unique` da tabela cobre a corrida entre dois
 * cadastros do escritório. A auditoria fica fora daqui (`createDrizzleOfficeWhatsappGroupAudit`).
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, eq } from 'drizzle-orm'

import { officeWhatsappGroups } from '../../database/database.schema.js'
import { violatedUniqueConstraint } from '../../database/postgres-error.support.js'
import {
  findWhatsappGroupNonOfficeOwner,
  findWhatsappGroupOfficeOwner,
  lockWhatsappGroupIdentity,
} from '../../database/whatsapp-group-identity.support.js'
import { resolveCompanyPermissions } from '../../identity/domain/authorization.policy.js'
import { DrizzleMembershipRepository } from '../../identity/infrastructure/drizzle-membership.repository.js'
import { OfficeWhatsappGroupTakenError } from '../domain/office-whatsapp-group.error.js'
import { canBeOfficeResponsible } from '../domain/office-responsible.policy.js'
import type {
  OfficeWhatsappGroupOwnerKind,
  OfficeWhatsappGroupRepositoryPort,
  OfficeWhatsappGroupView,
} from '../application/office-whatsapp-group.use-case.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const GROUP_UNIQUE = 'office_whatsapp_groups_company_group_unique'

const VIEW_COLUMNS = {
  createdAt: officeWhatsappGroups.createdAt,
  enabled: officeWhatsappGroups.enabled,
  groupJid: officeWhatsappGroups.groupJid,
  groupName: officeWhatsappGroups.groupName,
  id: officeWhatsappGroups.id,
  responsibleUserId: officeWhatsappGroups.responsibleUserId,
  updatedAt: officeWhatsappGroups.updatedAt,
}

type GroupRow = {
  readonly createdAt: Date
  readonly enabled: boolean
  readonly groupJid: string
  readonly groupName: string
  readonly id: string
  readonly responsibleUserId: string
  readonly updatedAt: Date
}

function toView(row: GroupRow): OfficeWhatsappGroupView {
  return {
    createdAt: row.createdAt.toISOString(),
    enabled: row.enabled,
    groupJid: row.groupJid,
    groupName: row.groupName,
    id: row.id,
    responsibleUserId: row.responsibleUserId,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export class DrizzleOfficeWhatsappGroupRepository implements OfficeWhatsappGroupRepositoryPort {
  private readonly memberships: DrizzleMembershipRepository

  public constructor(private readonly database: Database) {
    this.memberships = new DrizzleMembershipRepository(database)
  }

  public async create(input: {
    readonly companyId: string
    readonly createdByUserId: string
    readonly groupJid: string
    readonly groupName: string
    readonly responsibleUserId: string
  }): Promise<OfficeWhatsappGroupView> {
    try {
      return await this.database.transaction(async (transaction) => {
        const identity = { companyId: input.companyId, groupJid: input.groupJid }
        await lockWhatsappGroupIdentity(transaction, identity)
        const other = await findWhatsappGroupNonOfficeOwner(transaction, identity)
        if (other !== null) throw new OfficeWhatsappGroupTakenError(other)
        if ((await findWhatsappGroupOfficeOwner(transaction, identity)) !== null) {
          throw new OfficeWhatsappGroupTakenError('office')
        }
        const [row] = await transaction
          .insert(officeWhatsappGroups)
          .values({
            companyId: input.companyId,
            createdByUserId: input.createdByUserId,
            groupJid: input.groupJid,
            groupName: input.groupName,
            responsibleUserId: input.responsibleUserId,
          })
          .returning(VIEW_COLUMNS)
        if (row === undefined) throw new Error('office whatsapp group insert returned no row')
        return toView(row)
      })
    } catch (error) {
      // Corrida entre dois cadastros do escritório pelo mesmo grupo: o unique do banco decide.
      if (violatedUniqueConstraint(error) === GROUP_UNIQUE) {
        throw new OfficeWhatsappGroupTakenError('office')
      }
      throw error
    }
  }

  /**
   * O grupo do escritório cadastrado (ligado ou não) com o responsável, ou `null`. Spec 355 T4.5: é o que o inbound do
   * Evolution, o despachante e a liquidação consultam; o `companyId` é sempre o do contexto, nunca o do payload.
   */
  public async findByGroup(input: {
    readonly companyId: string
    readonly groupJid: string
  }): Promise<{
    readonly enabled: boolean
    readonly groupName: string
    readonly responsibleUserId: string
  } | null> {
    const [row] = await this.database
      .select({
        enabled: officeWhatsappGroups.enabled,
        groupName: officeWhatsappGroups.groupName,
        responsibleUserId: officeWhatsappGroups.responsibleUserId,
      })
      .from(officeWhatsappGroups)
      .where(
        and(
          eq(officeWhatsappGroups.companyId, input.companyId),
          eq(officeWhatsappGroups.groupJid, input.groupJid),
        ),
      )
      .limit(1)
    return row ?? null
  }

  public async findOwner(input: {
    readonly companyId: string
    readonly groupJid: string
  }): Promise<OfficeWhatsappGroupOwnerKind | null> {
    if ((await findWhatsappGroupOfficeOwner(this.database, input)) !== null) return 'office'
    return findWhatsappGroupNonOfficeOwner(this.database, input)
  }

  public async isEligibleResponsible(input: {
    readonly companyId: string
    readonly userId: string
  }): Promise<boolean> {
    const membership = await this.memberships.findActiveByUserAndCompany({
      companyId: input.companyId,
      userId: input.userId,
    })
    if (membership === null) return false
    return canBeOfficeResponsible(
      resolveCompanyPermissions({
        granted: membership.grantedPermissions,
        roles: membership.roles,
      }),
    )
  }

  public async list(input: {
    readonly companyId: string
  }): Promise<readonly OfficeWhatsappGroupView[]> {
    const rows = await this.database
      .select(VIEW_COLUMNS)
      .from(officeWhatsappGroups)
      .where(eq(officeWhatsappGroups.companyId, input.companyId))
      .orderBy(asc(officeWhatsappGroups.createdAt), asc(officeWhatsappGroups.id))
    return rows.map(toView)
  }

  public async remove(input: {
    readonly companyId: string
    readonly id: string
  }): Promise<OfficeWhatsappGroupView | null> {
    const [row] = await this.database
      .delete(officeWhatsappGroups)
      .where(
        and(
          eq(officeWhatsappGroups.companyId, input.companyId),
          eq(officeWhatsappGroups.id, input.id),
        ),
      )
      .returning(VIEW_COLUMNS)
    return row === undefined ? null : toView(row)
  }

  public async update(input: {
    readonly companyId: string
    readonly enabled: boolean | undefined
    readonly id: string
    readonly responsibleUserId: string | undefined
  }): Promise<OfficeWhatsappGroupView | null> {
    const values: { enabled?: boolean; responsibleUserId?: string; updatedAt: Date } = {
      updatedAt: new Date(),
    }
    if (input.enabled !== undefined) values.enabled = input.enabled
    if (input.responsibleUserId !== undefined) values.responsibleUserId = input.responsibleUserId
    const [row] = await this.database
      .update(officeWhatsappGroups)
      .set(values)
      .where(
        and(
          eq(officeWhatsappGroups.companyId, input.companyId),
          eq(officeWhatsappGroups.id, input.id),
        ),
      )
      .returning(VIEW_COLUMNS)
    return row === undefined ? null : toView(row)
  }
}
