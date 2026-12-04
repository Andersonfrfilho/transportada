/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { normalizeTaxId } from '../../shared/tax-id.service.js'
import {
  ContractorConversationNotAuthorizedError,
  ContractorNotBoundError,
  ContractorPickupsNotEnabledError,
} from './contractor-portal.error.js'

export type ContractorBinding = {
  readonly contractorId: string
  readonly taxId: string
}

/**
 * O recorte do contratante, e ele é **derivado da conta**. O tipo não tem construtor público de
 * propósito: só `resolveContractorScope` o produz, a partir do que o banco disse estar amarrado
 * àquela membership — não há caminho em que um documento vindo da requisição vire escopo.
 */
export type ContractorScope = {
  readonly contractorIds: readonly string[]
  readonly taxIds: readonly string[]
}

/**
 * ADR-0050 §2: o documento **nunca chega do cliente**. Esta função é a única fonte do escopo, e ela
 * recebe vínculo, não filtro — aceitar aqui um "documento pedido" seria a mesma classe de falha que
 * aceitar `companyId` no corpo.
 *
 * Sem vínculo é recusa, não lista vazia: ver `ContractorNotBoundError`.
 */
export function resolveContractorScope(bindings: readonly ContractorBinding[]): ContractorScope {
  const taxIds = new Set<string>()
  const contractorIds = new Set<string>()

  for (const binding of bindings) {
    const taxId = normalizeTaxId(binding.taxId)
    // Documento em branco no cadastro não vira escopo: casar com string vazia alcançaria participante
    // sem documento, que é justamente a nota de terceiro que este recorte existe para não mostrar.
    if (taxId.length === 0) continue
    taxIds.add(taxId)
    contractorIds.add(binding.contractorId)
  }

  if (taxIds.size === 0) throw new ContractorNotBoundError()

  return { contractorIds: [...contractorIds], taxIds: [...taxIds] }
}

/**
 * Spec 348 D21: o vínculo da conta com o que ela pode fazer além de consultar. `conversationEnabled`
 * já chega **efetivo** do banco: cliente ligado (`contractors.portal_conversation_enabled`) **e**
 * vínculo ligado (`contractor_portal_bindings.conversation_enabled`).
 */
export type ContractorBindingAccess = ContractorBinding & {
  readonly conversationEnabled: boolean
}

/**
 * Spec 348 D21: o recorte de **conversa e tratamento de ocorrência** — o mesmo de
 * `resolveContractorScope`, só com os vínculos autorizados. Consulta, mapa, agendamento e alteração
 * de endereço seguem no recorte inteiro (D22); conversa e decisão usam este.
 *
 * A ordem dos erros é a do portal: conta sem vínculo nenhum é `ContractorNotBoundError` (a mesma
 * recusa de qualquer rota do portal); conta com vínculo e nenhum autorizado é
 * `ContractorConversationNotAuthorizedError` (403). Com parte autorizada, a ocorrência de cliente
 * não autorizado fica **fora** do recorte e responde como as outras de fora (404).
 */
export function resolveContractorConversationScope(
  bindings: readonly ContractorBindingAccess[],
): ContractorScope {
  // Sem vínculo válido nenhum é a recusa de sempre, antes de falar de conversa.
  resolveContractorScope(bindings)

  const authorized = bindings.filter((binding) => binding.conversationEnabled)
  if (authorized.length === 0) throw new ContractorConversationNotAuthorizedError()

  try {
    return resolveContractorScope(authorized)
  } catch (error) {
    if (error instanceof ContractorNotBoundError)
      throw new ContractorConversationNotAuthorizedError()
    throw error
  }
}

/** Spec 348 D21: a conta pode conversar e tratar ocorrência em pelo menos um cliente? Para a tela. */
export function canContractorConverse(bindings: readonly ContractorBindingAccess[]): boolean {
  try {
    resolveContractorConversationScope(bindings)
    return true
  } catch (error) {
    if (error instanceof ContractorConversationNotAuthorizedError) return false
    throw error
  }
}

/** Spec 354 RF-B6: o vínculo com a chave "Mostrar Coletas no portal" do cliente (`contractors.show_pickups_in_portal`). */
export type ContractorBindingPickups = ContractorBinding & {
  readonly pickupsEnabled: boolean
}

/**
 * Spec 354 RF-B6: o recorte das **coletas** — o de consulta filtrado pelos clientes com a chave ligada. Conta sem
 * vínculo é `ContractorNotBoundError`; com vínculo e nenhum cliente ligado, `ContractorPickupsNotEnabledError` (403).
 * Com parte ligada, o pedido de cliente desligado fica fora do recorte e responde como inexistente.
 */
export function resolveContractorPickupScope(
  bindings: readonly ContractorBindingPickups[],
): ContractorScope {
  resolveContractorScope(bindings)

  const enabled = bindings.filter((binding) => binding.pickupsEnabled)
  if (enabled.length === 0) throw new ContractorPickupsNotEnabledError()

  try {
    return resolveContractorScope(enabled)
  } catch (error) {
    if (error instanceof ContractorNotBoundError) throw new ContractorPickupsNotEnabledError()
    throw error
  }
}

/** Spec 354 RF-B6: a aba Coletas aparece? Admin com vários clientes vê se **algum** estiver ligado. */
export function canContractorUsePickups(bindings: readonly ContractorBindingPickups[]): boolean {
  try {
    resolveContractorPickupScope(bindings)
    return true
  } catch (error) {
    if (error instanceof ContractorPickupsNotEnabledError) return false
    if (error instanceof ContractorNotBoundError) return false
    throw error
  }
}
