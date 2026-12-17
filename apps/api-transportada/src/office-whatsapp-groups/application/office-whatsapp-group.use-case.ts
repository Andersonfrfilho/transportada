/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T2.2: o cadastro do grupo de WhatsApp do escritório. O grupo age por procuração do responsável (D2), então
 * a membership dele com `cte.manage` e `cte.submit` é conferida antes de gravar. A conferência é só do caso de uso: a trava do
 * repositório reconfere o dono do grupo (`jid`) na transação do insert, mas NÃO a elegibilidade do responsável, nem em `update`.
 * O que protege uma membership que perde as permissões depois é a revalidação em tempo de uso (preview, confirmação, liquidação e
 * `faturar` resolvem o ator de novo). Toda escrita audita `office_whatsapp_group.*` sem telefone.
 */
import type { CompanyPermission } from '../../identity/domain/authorization.policy.js'
import { ApiError } from '../../shared/api.error.js'
import { HTTP_ERROR } from '../../shared/api.constant.js'
import { CTE_ISSUANCE_PERMISSIONS } from '../../shared/cte-issuance-permissions.constant.js'
import type { EvolutionGroup } from '../../whatsapp/application/whatsapp-evolution.port.js'
import {
  OfficeWhatsappGroupNotFoundError,
  OfficeWhatsappGroupResponsibleInvalidError,
  OfficeWhatsappGroupTakenError,
} from '../domain/office-whatsapp-group.error.js'

/** Sem `readonly`: o dublê da T2.1 atualiza `enabled` e o responsável nas linhas em memória. */
export type OfficeWhatsappGroupView = {
  createdAt: string
  enabled: boolean
  groupJid: string
  groupName: string
  id: string
  responsibleUserId: string
  updatedAt: string
}

export type OfficeWhatsappGroupOwnerKind = 'contractor' | 'driver' | 'office'

export type OfficeWhatsappGroupAuditEvent = {
  readonly action:
    | 'office_whatsapp_group.created'
    | 'office_whatsapp_group.deleted'
    | 'office_whatsapp_group.updated'
  readonly actorUserId: string
  readonly companyId: string
  readonly correlationId: string
  readonly entityId: string
}

export type OfficeWhatsappGroupRepositoryPort = {
  /** `OfficeWhatsappGroupTakenError` se outro dono aparecer sob concorrência (trava na transação). */
  create(input: {
    readonly companyId: string
    readonly createdByUserId: string
    readonly groupJid: string
    readonly groupName: string
    readonly responsibleUserId: string
  }): Promise<OfficeWhatsappGroupView>
  findOwner(input: {
    readonly companyId: string
    readonly groupJid: string
  }): Promise<OfficeWhatsappGroupOwnerKind | null>
  isEligibleResponsible(input: {
    readonly companyId: string
    readonly userId: string
  }): Promise<boolean>
  list(input: { readonly companyId: string }): Promise<readonly OfficeWhatsappGroupView[]>
  remove(input: {
    readonly companyId: string
    readonly id: string
  }): Promise<OfficeWhatsappGroupView | null>
  update(input: {
    readonly companyId: string
    readonly enabled: boolean | undefined
    readonly id: string
    readonly responsibleUserId: string | undefined
  }): Promise<OfficeWhatsappGroupView | null>
}

export type OfficeWhatsappGroupActor = {
  readonly actorUserId: string
  readonly companyId: string
  readonly correlationId: string
}

/** As permissões do ator: só `settings.manage` não delega o que ele mesmo não pode (D2). */
type OfficeWhatsappGroupDelegator = OfficeWhatsappGroupActor & {
  readonly actorPermissions: ReadonlySet<CompanyPermission>
}

export function createOfficeWhatsappGroupUseCase(dependencies: {
  readonly audit: { readonly record: (event: OfficeWhatsappGroupAuditEvent) => Promise<void> }
  readonly listEvolutionGroups: (input: {
    readonly companyId: string
  }) => Promise<readonly EvolutionGroup[]>
  readonly repository: OfficeWhatsappGroupRepositoryPort
}) {
  const { audit, repository } = dependencies

  async function assertResponsibleEligible(companyId: string, userId: string): Promise<void> {
    if (!(await repository.isEligibleResponsible({ companyId, userId }))) {
      throw new OfficeWhatsappGroupResponsibleInvalidError()
    }
  }

  /** O grupo age por procuração: nomear (ou religar) um responsável que não é o próprio ator exige o que ele delega. */
  function assertCanDelegateTo(
    actor: OfficeWhatsappGroupDelegator,
    responsibleUserId: string,
  ): void {
    if (actor.actorUserId === responsibleUserId) return
    if (CTE_ISSUANCE_PERMISSIONS.every((permission) => actor.actorPermissions.has(permission))) {
      return
    }
    throw new ApiError(HTTP_ERROR.forbidden)
  }

  return {
    list: (input: { readonly companyId: string }) => repository.list(input),

    /** Os grupos da instância, cada um com o dono atual (`null` se livre). */
    async listAvailable(input: { readonly companyId: string }) {
      const groups = await dependencies.listEvolutionGroups(input)
      return Promise.all(
        groups.map(async (group) => {
          const kind = await repository.findOwner({
            companyId: input.companyId,
            groupJid: group.groupJid,
          })
          return {
            groupJid: group.groupJid,
            name: group.name,
            owner: kind === null ? null : { kind },
          }
        }),
      )
    },

    async create(
      input: OfficeWhatsappGroupDelegator & {
        readonly groupJid: string
        readonly groupName: string
        readonly responsibleUserId: string
      },
    ): Promise<OfficeWhatsappGroupView> {
      const owner = await repository.findOwner({
        companyId: input.companyId,
        groupJid: input.groupJid,
      })
      if (owner !== null) throw new OfficeWhatsappGroupTakenError(owner)
      assertCanDelegateTo(input, input.responsibleUserId)
      await assertResponsibleEligible(input.companyId, input.responsibleUserId)
      const view = await repository.create({
        companyId: input.companyId,
        createdByUserId: input.actorUserId,
        groupJid: input.groupJid,
        groupName: input.groupName,
        responsibleUserId: input.responsibleUserId,
      })
      await audit.record({
        action: 'office_whatsapp_group.created',
        actorUserId: input.actorUserId,
        companyId: input.companyId,
        correlationId: input.correlationId,
        entityId: view.id,
      })
      return view
    },

    async update(
      input: OfficeWhatsappGroupDelegator & {
        readonly enabled: boolean | undefined
        readonly id: string
        readonly responsibleUserId: string | undefined
      },
    ): Promise<OfficeWhatsappGroupView> {
      if (input.responsibleUserId !== undefined) {
        assertCanDelegateTo(input, input.responsibleUserId)
        await assertResponsibleEligible(input.companyId, input.responsibleUserId)
      } else if (input.enabled === true) {
        // Religar põe de volta a procuração do responsável atual a funcionar: vale a mesma regra.
        const current = (await repository.list({ companyId: input.companyId })).find(
          (group) => group.id === input.id,
        )
        if (current !== undefined) assertCanDelegateTo(input, current.responsibleUserId)
      }
      const view = await repository.update({
        companyId: input.companyId,
        enabled: input.enabled,
        id: input.id,
        responsibleUserId: input.responsibleUserId,
      })
      if (view === null) throw new OfficeWhatsappGroupNotFoundError()
      await audit.record({
        action: 'office_whatsapp_group.updated',
        actorUserId: input.actorUserId,
        companyId: input.companyId,
        correlationId: input.correlationId,
        entityId: input.id,
      })
      return view
    },

    async remove(input: OfficeWhatsappGroupActor & { readonly id: string }): Promise<void> {
      const view = await repository.remove({ companyId: input.companyId, id: input.id })
      if (view === null) throw new OfficeWhatsappGroupNotFoundError()
      await audit.record({
        action: 'office_whatsapp_group.deleted',
        actorUserId: input.actorUserId,
        companyId: input.companyId,
        correlationId: input.correlationId,
        entityId: input.id,
      })
    },
  }
}

export type OfficeWhatsappGroupUseCase = ReturnType<typeof createOfficeWhatsappGroupUseCase>
