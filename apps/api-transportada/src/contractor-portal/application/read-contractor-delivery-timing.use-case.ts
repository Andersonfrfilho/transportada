/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7/T6.8: os tempos do relatório. Como o resumo, recebem vínculo (via `resolveScope`), nunca documento.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type {
  ContractorOccurrenceStages,
  ContractorRecipientDwell,
} from './contractor-delivery-timing.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

type TimingInput = {
  readonly context: CompanyContext
  readonly period: ContractorDeliveryPeriod
}

export type ReadContractorOccurrenceStagesUseCase = (
  input: TimingInput,
) => Promise<ContractorOccurrenceStages>
export type ReadContractorRecipientDwellUseCase = (
  input: TimingInput,
) => Promise<ContractorRecipientDwell>

export function createReadContractorOccurrenceStagesUseCase(dependencies: {
  readonly repository: ContractorPortalRepositoryPort
}): ReadContractorOccurrenceStagesUseCase {
  return async ({ context, period }) => {
    const scope = await dependencies.repository.resolveScope({ context })

    return dependencies.repository.summarizeOccurrenceStages({ context, period, scope })
  }
}

export function createReadContractorRecipientDwellUseCase(dependencies: {
  readonly repository: ContractorPortalRepositoryPort
}): ReadContractorRecipientDwellUseCase {
  return async ({ context, period }) => {
    const scope = await dependencies.repository.resolveScope({ context })

    return dependencies.repository.summarizeRecipientDwell({ context, period, scope })
  }
}
