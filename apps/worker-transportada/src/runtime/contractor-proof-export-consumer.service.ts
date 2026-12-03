/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: o consumidor do trilho `contractor-proof-export.v1`. A geração é idempotente pelo claim
 * no banco, então a reentrega do RabbitMQ não duplica nada. Erro de geração é tratado dentro do caso
 * de uso (nova tentativa persistida ou `failed`); só o que escapa dele — banco fora, por exemplo — usa
 * o retry do broker.
 */
import type { RabbitMqConsumer, RabbitMqProvider } from '@adatechnology/rabbitmq-provider'

import type {
  ContractorProofExportOutcome,
  GenerateContractorProofExportParams,
} from '../contractor-proof-export/application/generate-contractor-proof-export.use-case.js'
import { safeLogError, safeLogInfo } from '../logging/safe-logger.service.js'
import {
  contractorProofExportEnvelopeV1Schema,
  type ContractorProofExportEnvelopeV1,
} from '../messaging/contractor-proof-export-envelope.schema.js'
import type { WorkerLogger } from '../shared/worker.types.js'

/** ⚠️ `prefetch` 1: a montagem lê centenas de fotos; uma por vez mantém o pico de memória previsível. */
const CONTRACTOR_PROOF_EXPORT_PREFETCH = 1

type ConsumerParams = {
  readonly generate: (
    params: GenerateContractorProofExportParams,
  ) => Promise<ContractorProofExportOutcome>
  readonly logger: WorkerLogger
  /** O `maxRetries` da topologia: na tentativa que o atinge, a mensagem vai para a fila morta. */
  readonly maxRetries: number
  readonly provider: RabbitMqProvider
}

/** Ids opacos; nunca filtro, nota, destinatário nem valor (`security.md` §1). */
function metadataOf(envelope: ContractorProofExportEnvelopeV1): Record<string, unknown> {
  return {
    companyId: envelope.companyId,
    eventId: envelope.eventId,
    exportId: envelope.payload.exportId,
  }
}

export async function startContractorProofExportConsumer(
  params: ConsumerParams,
): Promise<RabbitMqConsumer> {
  return params.provider.consume<ContractorProofExportEnvelopeV1>({
    decode: (value) => contractorProofExportEnvelopeV1Schema.parse(value),
    handler: async ({ payload, retryCount }) => {
      try {
        const outcome = await params.generate({
          companyId: payload.companyId,
          correlationId: payload.correlationId,
          exportId: payload.payload.exportId,
        })
        // Falha definitiva sobe como erro: é o aviso à equipe enquanto o alerta do sino não existe.
        const log = outcome === 'failed' ? safeLogError : safeLogInfo
        log({
          logger: params.logger,
          message: `contractor_proof_export_${outcome}`,
          metadata: metadataOf(payload),
        })
        return { type: 'ack' }
      } catch (error) {
        safeLogError({
          logger: params.logger,
          message: 'contractor_proof_export_failed',
          metadata: {
            ...metadataOf(payload),
            reason: error instanceof Error ? error.name : 'unknown',
          },
        })
        // O pedido fica `generating` até o claim vencer; a varredura o retoma ou o encerra.
        return retryCount < params.maxRetries ? { type: 'retry' } : { type: 'dead-letter' }
      }
    },
    prefetch: CONTRACTOR_PROOF_EXPORT_PREFETCH,
  })
}
