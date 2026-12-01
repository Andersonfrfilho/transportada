/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2b (D12, CA08): o envio sozinho do XML ao cliente. Dois gatilhos, decididos pelo Anderson (01/12): o
 * **despacho** da viagem (todas as notas vivas) e o **vínculo tardio** de nota (spec 257, só as notas que entraram).
 * Nunca no rascunho: a rota ainda muda.
 *
 * Cada nota é um `SendNfeXmlToClient` da automação, em série, com a chave `nfe-xml-auto:<vínculo>`: o mesmo vínculo
 * nunca dispara duas vezes (despacho repetido, corrida de dois despachos, vínculo tardio da nota que já estava), e
 * salvar a rota de novo não reenvia. Quem decide se a nota precisa do XML, para quem vai e o "não enviado" com motivo
 * é o caso de uso (parada marcada sem e-mail → `skipped`/`no_recipient`).
 *
 * ⚠️ **Nunca lança.** Roda depois do commit do despacho ou do vínculo; erro aqui não pode desfazer nem responder erro
 * sobre o que já deu certo. Falha de uma nota vai a log (só ids e código) e as outras seguem.
 */
import { ApiError } from '../../shared/api.error.js'
import type { SendNfeXmlToClient } from './nfe-xml-delivery.port.js'

export const NFE_XML_AUTOMATIC_FAILED_LOG_EVENT = 'nfe_xml_automatic_delivery_failed'

export type NfeXmlAutomaticTrigger = 'dispatch' | 'late_link'

export type NfeXmlAutomaticLogger = {
  error(message: string, metadata?: Record<string, unknown>): void
}

export type NfeXmlAutomaticDocumentsPort = {
  /** Os vínculos vivos (não liberados) da viagem, na ordem das paradas. */
  listLiveTripDocumentIds(input: {
    readonly companyId: string
    readonly tripId: string
  }): Promise<readonly string[]>
}

export type NfeXmlAutomaticDelivery = {
  /** Depois do commit do despacho: todas as notas vivas da viagem. */
  onTripDispatched(input: { readonly companyId: string; readonly tripId: string }): Promise<void>
  /** Depois do commit do vínculo tardio (spec 257): só as notas que entraram. */
  onDocumentsLinked(input: {
    readonly companyId: string
    readonly tripDocumentIds: readonly string[]
    readonly tripId: string
  }): Promise<void>
}

/** A chave do envio automático de um vínculo: a mesma em todo gatilho, para o segundo devolver o primeiro. */
export function nfeXmlAutomaticIdempotencyKey(tripDocumentId: string): string {
  return `nfe-xml-auto:${tripDocumentId}`
}

function errorCodeOf(error: unknown): string {
  if (error instanceof ApiError) return error.code
  return error instanceof Error ? error.name : 'UnknownError'
}

export function createNfeXmlAutomaticDelivery(dependencies: {
  readonly documents: NfeXmlAutomaticDocumentsPort
  readonly logger: NfeXmlAutomaticLogger
  readonly send: SendNfeXmlToClient
}): NfeXmlAutomaticDelivery {
  const { documents, logger, send } = dependencies

  async function sendEach(params: {
    readonly companyId: string
    readonly trigger: NfeXmlAutomaticTrigger
    readonly tripDocumentIds: readonly string[]
    readonly tripId: string
  }): Promise<void> {
    const { companyId, trigger, tripId } = params
    for (const tripDocumentId of new Set(params.tripDocumentIds)) {
      try {
        await send({
          companyId,
          correlationId: `nfe-xml-auto:${trigger}:${tripId}`,
          idempotencyKey: nfeXmlAutomaticIdempotencyKey(tripDocumentId),
          recipients: [],
          requester: { kind: 'automation' },
          resend: false,
          target: { documentId: tripDocumentId, scope: 'trip', tripId },
        })
      } catch (error) {
        logger.error(NFE_XML_AUTOMATIC_FAILED_LOG_EVENT, {
          companyId,
          errorCode: errorCodeOf(error),
          trigger,
          tripDocumentId,
          tripId,
        })
      }
    }
  }

  return {
    async onTripDispatched({ companyId, tripId }) {
      let tripDocumentIds: readonly string[]
      try {
        tripDocumentIds = await documents.listLiveTripDocumentIds({ companyId, tripId })
      } catch (error) {
        logger.error(NFE_XML_AUTOMATIC_FAILED_LOG_EVENT, {
          companyId,
          errorCode: errorCodeOf(error),
          trigger: 'dispatch',
          tripId,
        })
        return
      }
      await sendEach({ companyId, trigger: 'dispatch', tripDocumentIds, tripId })
    },

    async onDocumentsLinked({ companyId, tripDocumentIds, tripId }) {
      await sendEach({ companyId, trigger: 'late_link', tripDocumentIds, tripId })
    },
  }
}
