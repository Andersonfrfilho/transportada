/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: a passada de recuperação e expiração do trilho de PDFs do portal. O molde de
 * `OutboxRelayLoop` a chama por `relayDueEntries` — o nome é o do contrato do laço, não o do trabalho.
 */
import { safeLogError, safeLogInfo } from '../../logging/safe-logger.service.js'
import { CONTRACTOR_PROOF_EXPORT_SWEEP_BATCH } from '../../shared/contractor-proof-export.constant.js'
import type { WorkerLogger } from '../../shared/worker.types.js'
import type { ContractorProofExportSweepPort } from './contractor-proof-export-sweep.port.js'

export function createContractorProofExportSweepRelay(dependencies: {
  readonly bucket: string
  readonly deleteObject: (input: { readonly bucket: string; readonly key: string }) => Promise<void>
  readonly logger: WorkerLogger
  readonly now: () => Date
  readonly repository: ContractorProofExportSweepPort
}): { relayDueEntries(): Promise<void> } {
  return {
    async relayDueEntries() {
      const result = await dependencies.repository.sweep({
        batchSize: CONTRACTOR_PROOF_EXPORT_SWEEP_BATCH,
        deleteObject: ({ key }) => dependencies.deleteObject({ bucket: dependencies.bucket, key }),
        now: dependencies.now(),
      })
      if (result.abandoned > 0) {
        safeLogError({
          logger: dependencies.logger,
          message: 'contractor_proof_export_abandoned',
          metadata: { count: result.abandoned },
        })
      }
      if (result.abandoned + result.expired + result.requeued + result.resumed === 0) return
      safeLogInfo({
        logger: dependencies.logger,
        message: 'contractor_proof_export_sweep',
        metadata: { ...result },
      })
    },
  }
}
