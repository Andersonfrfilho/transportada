/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { HTTP_ERROR } from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import { advancedFilterTaxIds } from '../domain/contractor-proof-advanced-filter.policy.js'
import type { AdvancedFilterModel } from '../domain/contractor-proof-advanced-filter.policy.js'

/** "Contratante" só vale para um CNPJ/CPF a que a conta está vinculada: outro valor é pedido inválido, nunca filtro vazio. */
export function assertAdvancedFilterWithinScope(
  advanced: AdvancedFilterModel | undefined,
  scopeTaxIds: readonly string[],
): void {
  if (advanced === undefined) return
  const allowed = new Set(scopeTaxIds)
  if (advancedFilterTaxIds(advanced).some((taxId) => !allowed.has(taxId))) {
    throw new ApiError(HTTP_ERROR.invalidRequest)
  }
}
