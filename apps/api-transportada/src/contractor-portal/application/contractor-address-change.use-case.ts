/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { ContractorAddressChangeStatus } from '../../database/contractor-address-change.schema.js'
import type { TripDocumentSeparationStatus, TripStatus } from '../../database/trip.schema.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  type AddressChangeBlockReason,
  resolveAddressChangeEligibility,
} from '../domain/address-change-eligibility.policy.js'
import {
  ContractorAddressChangeAlreadyDecidedError,
  ContractorAddressChangeNotAllowedError,
  ContractorAddressChangeNotInTripError,
  ContractorAddressChangeRequestNotFoundError,
  ContractorDeliveryNotFoundError,
} from '../domain/contractor-portal.error.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'

export type AddressChangeAddress = {
  readonly city: string
  readonly complement: string | null
  readonly district: string | null
  readonly number: string
  /** Só os 8 dígitos. */
  readonly postalCode: string
  readonly state: string
  readonly street: string
}

export type AddressChangeRequestRecord = AddressChangeAddress & {
  /** Código IBGE resolvido no pedido; `null` quando nenhuma nota da empresa conhecia a cidade. */
  readonly cityCode: string | null
  readonly createdAt: Date
  readonly decidedAt: Date | null
  readonly decisionNote: string | null
  readonly id: string
  readonly reason: string | null
  readonly status: ContractorAddressChangeStatus
}

/** O estado da nota que decide a janela, mais onde ela está na viagem (quando está). */
export type AddressChangeDocumentState = {
  readonly deliveredAt: Date | null
  readonly separationStatus: TripDocumentSeparationStatus | null
  /** `trip_documents.id` do vínculo vivo; `null` com a nota fora de viagem. */
  readonly tripDocumentId: string | null
  readonly tripId: string | null
  readonly tripStatus: TripStatus | null
}

export type AddressChangeTarget = AddressChangeDocumentState & {
  readonly nfeDocumentId: string
}

export type AddressChangeDecisionCandidate = {
  readonly document: AddressChangeDocumentState
  readonly request: AddressChangeRequestRecord
  /** Nome do perfil de quem pediu — vai ao `requestedBy` do desvio. */
  readonly requesterName: string
}

export type ContractorAddressChangeRepositoryPort = {
  /** `null` quando a chave não é de nota dele ou não existe — as duas respondem igual. */
  findTarget(input: {
    readonly accessKey: string
    readonly companyId: string
    readonly scope: ContractorScope
  }): Promise<AddressChangeTarget | null>
  findLatestRequest(input: {
    readonly companyId: string
    readonly nfeDocumentId: string
  }): Promise<AddressChangeRequestRecord | null>
  /** Código IBGE de outra nota da empresa na mesma cidade/UF; `null` quando ninguém sabe. */
  resolveCityCode(input: {
    readonly city: string
    readonly companyId: string
    readonly state: string
  }): Promise<string | null>
  /** Lança `ContractorAddressChangeAlreadyPendingError` quando já há um pedido aberto da nota. */
  insertPending(input: {
    readonly address: AddressChangeAddress
    readonly cityCode: string | null
    readonly companyId: string
    readonly nfeDocumentId: string
    readonly reason: string | null
    readonly requestedByMembershipId: string
  }): Promise<AddressChangeRequestRecord>
  findForDecision(input: {
    readonly companyId: string
    readonly requestId: string
  }): Promise<AddressChangeDecisionCandidate | null>
  /**
   * `UPDATE … WHERE status = 'pending'`: devolve `false` quando outro já decidiu. É a trava da
   * decisão — duas confirmações simultâneas não aplicam dois desvios.
   */
  claimDecision(input: {
    readonly companyId: string
    readonly decidedByMembershipId: string
    readonly decisionNote: string | null
    readonly requestId: string
    readonly status: 'confirmed' | 'refused'
  }): Promise<boolean>
  /** Desfaz a trava quando o desvio falhou depois dela: o pedido volta a esperar. */
  releaseClaim(input: { readonly companyId: string; readonly requestId: string }): Promise<void>
  attachOverride(input: {
    readonly companyId: string
    readonly overrideId: string
    readonly requestId: string
  }): Promise<void>
}

export type AddressChangeOverrideApplier = (input: {
  readonly context: CompanyContext
  readonly documentId: string
  readonly newAddress: {
    readonly cityCode: string | null
    readonly number: string | null
    readonly postalCode: string | null
  }
  readonly newLabel: string
  readonly reason: string
  readonly requestedBy: string
  readonly tripId: string
}) => Promise<{ readonly id: string }>

export type ContractorAddressChangeState = {
  readonly eligibility:
    | { readonly allowed: true; readonly reason: null }
    | { readonly allowed: false; readonly reason: AddressChangeBlockReason }
  readonly request: AddressChangeRequestRecord | null
}

const DEFAULT_REASON = 'Pedido da contratante pelo portal'

/**
 * Spec 348 D23 / T4c. A regra da janela mora em `resolveAddressChangeEligibility` e é aplicada aqui,
 * nos dois lados: quando a contratante pede e quando o escritório confirma (a nota pode ter embarcado
 * no meio). O pedido nunca muda a nota sozinho — confirmar é aplicar o desvio da ADR-0043 §3 pelo
 * mesmo caso de uso do painel, com a contratante como `requestedBy` e o operador como ator.
 */
export function createContractorAddressChangeUseCase(dependencies: {
  readonly applyOverride: AddressChangeOverrideApplier
  readonly repository: ContractorAddressChangeRepositoryPort
  readonly resolveScope: (input: { readonly context: CompanyContext }) => Promise<ContractorScope>
}) {
  const { repository } = dependencies

  async function findOwnTarget(input: {
    readonly accessKey: string
    readonly context: CompanyContext
  }): Promise<AddressChangeTarget> {
    const scope = await dependencies.resolveScope({ context: input.context })
    const target = await repository.findTarget({
      accessKey: input.accessKey,
      companyId: input.context.companyId,
      scope,
    })
    if (target === null) throw new ContractorDeliveryNotFoundError()
    return target
  }

  return {
    /** Portal: a janela de agora e o último pedido da nota (aberto ou decidido). */
    async read(input: {
      readonly accessKey: string
      readonly context: CompanyContext
    }): Promise<ContractorAddressChangeState> {
      const target = await findOwnTarget(input)
      const request = await repository.findLatestRequest({
        companyId: input.context.companyId,
        nfeDocumentId: target.nfeDocumentId,
      })
      const eligibility = resolveAddressChangeEligibility(target)

      return {
        eligibility: eligibility.allowed
          ? { allowed: true, reason: null }
          : { allowed: false, reason: eligibility.reason },
        request,
      }
    },

    /** Portal: grava o pedido aberto. `409` com motivo fora da janela; `409` com outro aberto. */
    async request(input: {
      readonly accessKey: string
      readonly address: AddressChangeAddress
      readonly context: CompanyContext
      readonly reason: string | null
    }): Promise<AddressChangeRequestRecord> {
      const target = await findOwnTarget(input)
      const eligibility = resolveAddressChangeEligibility(target)
      if (!eligibility.allowed) throw new ContractorAddressChangeNotAllowedError(eligibility.reason)

      const cityCode = await repository.resolveCityCode({
        city: input.address.city,
        companyId: input.context.companyId,
        state: input.address.state,
      })

      return repository.insertPending({
        address: input.address,
        cityCode,
        companyId: input.context.companyId,
        nfeDocumentId: target.nfeDocumentId,
        reason: input.reason,
        requestedByMembershipId: input.context.membershipId,
      })
    },

    /**
     * Escritório: confirma e aplica. A trava (`claimDecision`) vem antes do desvio para dois cliques
     * não aplicarem dois; se o desvio falhar, a trava é desfeita e o erro sobe.
     */
    async confirm(input: {
      readonly context: CompanyContext
      readonly requestId: string
    }): Promise<{ readonly id: string; readonly status: 'confirmed' }> {
      const candidate = await readPendingCandidate(input)
      const eligibility = resolveAddressChangeEligibility(candidate.document)
      if (!eligibility.allowed) throw new ContractorAddressChangeNotAllowedError(eligibility.reason)
      const { tripDocumentId, tripId } = candidate.document
      if (tripDocumentId === null || tripId === null)
        throw new ContractorAddressChangeNotInTripError()

      const claimed = await repository.claimDecision({
        companyId: input.context.companyId,
        decidedByMembershipId: input.context.membershipId,
        decisionNote: null,
        requestId: input.requestId,
        status: 'confirmed',
      })
      if (!claimed) throw new ContractorAddressChangeAlreadyDecidedError()

      let override: { readonly id: string }
      try {
        override = await dependencies.applyOverride({
          context: input.context,
          documentId: tripDocumentId,
          newAddress: {
            cityCode: candidate.request.cityCode,
            number: candidate.request.number,
            postalCode: candidate.request.postalCode,
          },
          newLabel: formatAddressChangeLabel(candidate.request),
          reason: candidate.request.reason ?? DEFAULT_REASON,
          requestedBy: `Contratante pelo portal: ${candidate.requesterName}`,
          tripId,
        })
      } catch (error) {
        await repository.releaseClaim({
          companyId: input.context.companyId,
          requestId: input.requestId,
        })
        throw error
      }
      await repository.attachOverride({
        companyId: input.context.companyId,
        overrideId: override.id,
        requestId: input.requestId,
      })

      return { id: input.requestId, status: 'confirmed' }
    },

    /** Escritório: recusa, com observação opcional que a contratante lê no portal. */
    async refuse(input: {
      readonly context: CompanyContext
      readonly note: string | null
      readonly requestId: string
    }): Promise<{ readonly id: string; readonly status: 'refused' }> {
      await readPendingCandidate(input)
      const claimed = await repository.claimDecision({
        companyId: input.context.companyId,
        decidedByMembershipId: input.context.membershipId,
        decisionNote: input.note,
        requestId: input.requestId,
        status: 'refused',
      })
      if (!claimed) throw new ContractorAddressChangeAlreadyDecidedError()

      return { id: input.requestId, status: 'refused' }
    },
  }

  async function readPendingCandidate(input: {
    readonly context: CompanyContext
    readonly requestId: string
  }): Promise<AddressChangeDecisionCandidate> {
    const candidate = await repository.findForDecision({
      companyId: input.context.companyId,
      requestId: input.requestId,
    })
    if (candidate === null) throw new ContractorAddressChangeRequestNotFoundError()
    if (candidate.request.status !== 'pending')
      throw new ContractorAddressChangeAlreadyDecidedError()
    return candidate
  }
}

export type ContractorAddressChangeUseCase = ReturnType<typeof createContractorAddressChangeUseCase>

/** O rótulo da parada e do histórico do desvio: o que o motorista e o operador leem. */
export function formatAddressChangeLabel(address: AddressChangeAddress): string {
  const street = [address.street, address.number].join(', ')
  const withComplement = address.complement === null ? street : `${street} - ${address.complement}`
  const place = `${address.city}/${address.state}`
  const area = address.district === null ? place : `${address.district}, ${place}`
  const postalCode = `${address.postalCode.slice(0, 5)}-${address.postalCode.slice(5)}`

  return `${withComplement} - ${area} · CEP ${postalCode}`
}
