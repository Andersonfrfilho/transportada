/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B4: a rota marcada por ordem do contratante. Como o resumo, recebe vínculo (via `resolveScope`),
 * nunca documento nem filtro.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorDeliveryRoute } from '../domain/contractor-delivery-route.policy.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

export type ReadContractorDeliveryRoutesUseCase = (input: {
  readonly context: CompanyContext
}) => Promise<readonly ContractorDeliveryRoute[]>

export function createReadContractorDeliveryRoutesUseCase(dependencies: {
  readonly repository: ContractorPortalRepositoryPort
}): ReadContractorDeliveryRoutesUseCase {
  return async ({ context }) => {
    const scope = await dependencies.repository.resolveScope({ context })

    return dependencies.repository.listDeliveryRoutes({ context, scope })
  }
}
