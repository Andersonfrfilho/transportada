/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq } from 'drizzle-orm'

import { contractorPortalBindings } from '../../database/client-portal.schema.js'
import { contractors } from '../../database/delivery-client.schema.js'
import { userInvitations } from '../../database/user-invitation.schema.js'
import {
  identityUserProfiles,
  membershipRoles,
  userCompanyMemberships,
} from '../../database/database.schema.js'
import { ContractorNotFoundError } from '../../delivery-clients/domain/delivery-client.error.js'
import { deriveCompanyUserStatus } from '../../identity/domain/company-user.policy.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type {
  ContractorPortalBinding,
  ContractorPortalBindingRepositoryPort,
} from '../application/contractor-portal-binding.port.js'
import {
  ContractorPortalBindingNotFoundError,
  ContractorPortalRoleRequiredError,
} from '../domain/contractor-portal.error.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const BINDING_COLUMNS = {
  contractorId: contractorPortalBindings.contractorId,
  conversationEnabled: contractorPortalBindings.conversationEnabled,
  email: identityUserProfiles.email,
  id: contractorPortalBindings.id,
  invitationExpiresAt: userInvitations.expiresAt,
  membershipId: contractorPortalBindings.membershipId,
  membershipStatus: userCompanyMemberships.status,
  name: identityUserProfiles.name,
  phone: identityUserProfiles.phone,
  userId: userCompanyMemberships.userId,
} as const

type BindingRow = {
  readonly contractorId: string
  readonly conversationEnabled: boolean
  readonly email: string
  readonly id: string
  readonly invitationExpiresAt: Date | null
  readonly membershipId: string
  readonly membershipStatus: string
  readonly name: string
  readonly phone: string
  readonly userId: string
}

/** Spec 348 T9: a situação da conta é a mesma regra da tela de usuários, nunca uma segunda. */
function toBinding(row: BindingRow): ContractorPortalBinding {
  return {
    contractorId: row.contractorId,
    conversationEnabled: row.conversationEnabled,
    email: row.email,
    id: row.id,
    invitationExpiresAt: row.invitationExpiresAt?.toISOString() ?? null,
    membershipId: row.membershipId,
    name: row.name,
    phone: row.phone,
    status: deriveCompanyUserStatus({
      hasPendingInvitation: row.invitationExpiresAt !== null,
      membershipStatus: row.membershipStatus === 'active' ? 'active' : 'disabled',
    }),
    userId: row.userId,
  }
}

export class DrizzleContractorPortalBindingRepository
  implements ContractorPortalBindingRepositoryPort
{
  public constructor(private readonly database: Database) {}

  public async bind(input: {
    readonly context: CompanyContext
    readonly contractorId: string
    readonly conversationEnabled?: boolean
    readonly membershipId: string
  }): Promise<ContractorPortalBinding> {
    const companyId = input.context.companyId

    await this.requireContractor(companyId, input.contractorId)
    await this.requireContractorRole(companyId, input.membershipId)

    /**
     * Amarrar duas vezes é o mesmo vínculo, não erro: quem administra clica de novo quando a rede
     * some, e o unique já garante que só existe uma linha.
     */
    const insert = this.database.insert(contractorPortalBindings).values({
      companyId,
      contractorId: input.contractorId,
      membershipId: input.membershipId,
      ...(input.conversationEnabled === undefined
        ? {}
        : { conversationEnabled: input.conversationEnabled }),
    })
    /** Spec 348 D25: amarrar de novo dizendo a chave da conversa grava a chave; sem dizer, mantém. */
    await (input.conversationEnabled === undefined
      ? insert.onConflictDoNothing()
      : insert.onConflictDoUpdate({
          set: { conversationEnabled: input.conversationEnabled, updatedAt: new Date() },
          target: [contractorPortalBindings.membershipId, contractorPortalBindings.contractorId],
        }))

    const [binding] = await this.selectBindings(companyId, input.contractorId, input.membershipId)
    if (binding === undefined) throw new ContractorPortalBindingNotFoundError()

    return binding
  }

  public async list(input: {
    readonly context: CompanyContext
    readonly contractorId: string
  }): Promise<readonly ContractorPortalBinding[]> {
    await this.requireContractor(input.context.companyId, input.contractorId)

    return this.selectBindings(input.context.companyId, input.contractorId)
  }

  public async setConversation(input: {
    readonly context: CompanyContext
    readonly contractorId: string
    readonly conversationEnabled: boolean
    readonly membershipId: string
  }): Promise<ContractorPortalBinding> {
    const companyId = input.context.companyId
    const updated = await this.database
      .update(contractorPortalBindings)
      .set({ conversationEnabled: input.conversationEnabled, updatedAt: new Date() })
      .where(
        and(
          eq(contractorPortalBindings.companyId, companyId),
          eq(contractorPortalBindings.contractorId, input.contractorId),
          eq(contractorPortalBindings.membershipId, input.membershipId),
        ),
      )
      .returning({ id: contractorPortalBindings.id })
    if (updated.length === 0) throw new ContractorPortalBindingNotFoundError()

    const [binding] = await this.selectBindings(companyId, input.contractorId, input.membershipId)
    if (binding === undefined) throw new ContractorPortalBindingNotFoundError()
    return binding
  }

  public async unbind(input: {
    readonly context: CompanyContext
    readonly contractorId: string
    readonly membershipId: string
  }): Promise<void> {
    const removed = await this.database
      .delete(contractorPortalBindings)
      .where(
        and(
          eq(contractorPortalBindings.companyId, input.context.companyId),
          eq(contractorPortalBindings.contractorId, input.contractorId),
          eq(contractorPortalBindings.membershipId, input.membershipId),
        ),
      )
      .returning({ id: contractorPortalBindings.id })

    if (removed.length === 0) throw new ContractorPortalBindingNotFoundError()
  }

  private async requireContractor(companyId: string, contractorId: string): Promise<void> {
    const [row] = await this.database
      .select({ id: contractors.id })
      .from(contractors)
      .where(and(eq(contractors.companyId, companyId), eq(contractors.id, contractorId)))
      .limit(1)

    if (row === undefined) throw new ContractorNotFoundError()
  }

  private async requireContractorRole(companyId: string, membershipId: string): Promise<void> {
    const [row] = await this.database
      .select({ role: membershipRoles.role })
      .from(userCompanyMemberships)
      .innerJoin(
        membershipRoles,
        and(
          eq(membershipRoles.membershipId, userCompanyMemberships.id),
          eq(membershipRoles.role, 'contractor'),
        ),
      )
      .where(
        and(
          eq(userCompanyMemberships.companyId, companyId),
          eq(userCompanyMemberships.id, membershipId),
        ),
      )
      .limit(1)

    if (row === undefined) throw new ContractorPortalRoleRequiredError()
  }

  private async selectBindings(
    companyId: string,
    contractorId: string,
    membershipId?: string,
  ): Promise<readonly ContractorPortalBinding[]> {
    const rows = await this.database
      .select(BINDING_COLUMNS)
      .from(contractorPortalBindings)
      .innerJoin(
        userCompanyMemberships,
        and(
          eq(userCompanyMemberships.companyId, contractorPortalBindings.companyId),
          eq(userCompanyMemberships.id, contractorPortalBindings.membershipId),
        ),
      )
      .innerJoin(
        identityUserProfiles,
        eq(identityUserProfiles.userId, userCompanyMemberships.userId),
      )
      // Um convite pendente por pessoa e empresa (índice parcial `..._pending_unique`): o left
      // join não duplica a linha.
      .leftJoin(
        userInvitations,
        and(
          eq(userInvitations.companyId, userCompanyMemberships.companyId),
          eq(userInvitations.userId, userCompanyMemberships.userId),
          eq(userInvitations.status, 'pending'),
        ),
      )
      .where(
        and(
          eq(contractorPortalBindings.companyId, companyId),
          eq(contractorPortalBindings.contractorId, contractorId),
          ...(membershipId === undefined
            ? []
            : [eq(contractorPortalBindings.membershipId, membershipId)]),
        ),
      )

    return rows.map(toBinding)
  }
}
