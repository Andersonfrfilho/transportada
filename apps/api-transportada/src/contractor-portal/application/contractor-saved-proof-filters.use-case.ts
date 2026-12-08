/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type {
  ViewPreferencesReaderPort,
  ViewPreferencesWriterPort,
} from '../../view-preferences/application/view-preferences.port.js'
import {
  readSavedProofFilters,
  SAVED_PROOF_FILTERS_VIEW_KEY,
} from '../domain/contractor-saved-proof-filter.policy.js'
import type { SavedProofFilters } from '../domain/contractor-saved-proof-filter.policy.js'

export type ContractorSavedProofFilters = {
  readonly read: (input: { readonly context: CompanyContext }) => Promise<SavedProofFilters>
  readonly replace: (input: {
    readonly context: CompanyContext
    readonly filters: SavedProofFilters
  }) => Promise<SavedProofFilters>
}

/**
 * Os filtros salvos moram na tabela genérica `view_preferences` (empresa + usuário + chave): nenhuma tabela nova,
 * e o isolamento por usuário é o que o painel já usa. A chave é fixa; o cliente nunca escolhe a chave.
 */
export function createContractorSavedProofFilters(dependencies: {
  readonly reader: ViewPreferencesReaderPort
  readonly writer: ViewPreferencesWriterPort
}): ContractorSavedProofFilters {
  return {
    async read({ context }) {
      const record = await dependencies.reader.find({
        companyId: context.companyId,
        userId: context.userId,
        viewKey: SAVED_PROOF_FILTERS_VIEW_KEY,
      })
      return readSavedProofFilters(record?.preferences ?? null)
    },
    async replace({ context, filters }) {
      const record = await dependencies.writer.save({
        companyId: context.companyId,
        preferences: { filters: [...filters.filters] },
        userId: context.userId,
        viewKey: SAVED_PROOF_FILTERS_VIEW_KEY,
      })
      return readSavedProofFilters(record.preferences)
    },
  }
}
