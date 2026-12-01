/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorPortalBinding } from './contractor-portal-binding.port.js'

/**
 * Spec 348 T9 (D25): dar acesso ao portal é **convidar e amarrar**, numa chamada só. Feito em duas
 * chamadas pela tela, a segunda que falhasse deixava uma conta `contractor` convidada e sem
 * documento nenhum — e o clique de novo esbarraria no contato já cadastrado. O convite é o mesmo
 * da tela de usuários (código por e-mail, papel `contractor`); o vínculo é o `portal-users` da 063.
 */
export type InviteContractorPortalUserInput = {
  readonly context: CompanyContext
  readonly contractorId: string
  /** D21 (T4b): o refino por conta já nasce marcado ou não; padrão desligado. */
  readonly conversationEnabled?: boolean
  readonly email: string
  readonly name: string
  readonly phone?: string
}

type InviteContractorPortalUserDependencies = {
  readonly bindPortalUser: {
    execute(input: {
      readonly context: CompanyContext
      readonly contractorId: string
      readonly conversationEnabled?: boolean
      readonly membershipId: string
    }): Promise<ContractorPortalBinding>
  }
  readonly inviteUser: {
    execute(input: {
      readonly channel: 'email'
      readonly contact: string
      readonly context: CompanyContext
      readonly email: string
      readonly name: string
      readonly phone?: string
      readonly roles: readonly ['contractor']
    }): Promise<{ readonly membershipId: string }>
  }
  /** Lido antes do convite: contratante inexistente é 404 sem criar ninguém no Keycloak. */
  readonly requireContractor: {
    execute(input: {
      readonly context: CompanyContext
      readonly contractorId: string
    }): Promise<unknown>
  }
}

export type InviteContractorPortalUserUseCase = {
  execute(input: InviteContractorPortalUserInput): Promise<ContractorPortalBinding>
}

export function createInviteContractorPortalUserUseCase(
  dependencies: InviteContractorPortalUserDependencies,
): InviteContractorPortalUserUseCase {
  return {
    async execute(input) {
      await dependencies.requireContractor.execute({
        context: input.context,
        contractorId: input.contractorId,
      })

      const invited = await dependencies.inviteUser.execute({
        channel: 'email',
        contact: input.email,
        context: input.context,
        email: input.email,
        name: input.name,
        ...(input.phone === undefined ? {} : { phone: input.phone }),
        roles: ['contractor'],
      })

      return dependencies.bindPortalUser.execute({
        context: input.context,
        contractorId: input.contractorId,
        ...(input.conversationEnabled === undefined
          ? {}
          : { conversationEnabled: input.conversationEnabled }),
        membershipId: invited.membershipId,
      })
    },
  }
}
