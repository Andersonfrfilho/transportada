/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContactsPort } from '../../companies/application/company-contacts.port.js'
import { resolveSupportWhatsapp } from '../domain/contractor-support.policy.js'

export type ContractorSupport = { readonly whatsapp: string | null }

/** A empresa vem do contexto autenticado; a contratante nunca nomeia empresa nem número. */
export function createReadContractorSupportUseCase(dependencies: {
  readonly contacts: CompanyContactsPort
}): {
  readonly execute: (input: { readonly companyId: string }) => Promise<ContractorSupport>
} {
  return {
    execute: async (input) => {
      const settings = await dependencies.contacts.load({ companyId: input.companyId })

      return { whatsapp: resolveSupportWhatsapp(settings.contacts) }
    },
  }
}
