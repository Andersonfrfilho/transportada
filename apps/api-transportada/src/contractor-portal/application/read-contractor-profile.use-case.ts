/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import { ContractorNotBoundError } from '../domain/contractor-portal.error.js'

export type ContractorProfileCompany = {
  readonly displayName: string
  readonly taxId: string
}

/**
 * Spec 348 T10 (D26). Só o que a conta pode ver de si: as empresas a que está amarrada (somente
 * leitura — vínculo é do escritório). `chatAuthorized` é `null` até a T4b criar a autorização por
 * cliente (D21): a tela esconde a linha em vez de afirmar um estado que o servidor ainda não tem.
 */
export type ContractorProfile = {
  readonly chatAuthorized: boolean | null
  readonly companies: readonly ContractorProfileCompany[]
}

export type ReadContractorProfileUseCase = (input: {
  readonly context: CompanyContext
}) => Promise<ContractorProfile>

export function createReadContractorProfileUseCase(dependencies: {
  readonly repository: {
    listProfileCompanies(input: {
      readonly context: CompanyContext
    }): Promise<readonly ContractorProfileCompany[]>
  }
}): ReadContractorProfileUseCase {
  return async ({ context }) => {
    const companies = await dependencies.repository.listProfileCompanies({ context })
    /** Sem vínculo é recusa, como em toda rota do portal: nunca perfil vazio. */
    if (companies.length === 0) throw new ContractorNotBoundError()
    return { chatAuthorized: null, companies }
  }
}
