/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2b (D12, CA08): o gatilho do envio automático. No despacho, todas as notas vivas da viagem; no vínculo
 * tardio, só as que entraram; cada uma pela automação, com a chave do vínculo; uma falha não para as outras e nunca
 * sobe. E o gancho: todo despacho comitado chama o gatilho, a corrida perdida não.
 */
import { describe, expect, test } from 'bun:test'

import type {
  SendNfeXmlToClientInput,
  SendNfeXmlToClientResult,
} from '../../src/nfe-xml-delivery/application/nfe-xml-delivery.port.js'
import {
  createNfeXmlAutomaticDelivery,
  NFE_XML_AUTOMATIC_FAILED_LOG_EVENT,
  nfeXmlAutomaticIdempotencyKey,
} from '../../src/nfe-xml-delivery/application/send-automatic-nfe-xml.service.js'
import { ApiError } from '../../src/shared/api.error.js'

const COMPANY_ID = '00000000-0000-4000-8000-00000000b001'
const TRIP_ID = '00000000-0000-4000-8000-00000000b002'

function harness(options: { failOn?: string; listFails?: boolean } = {}) {
  const sent: SendNfeXmlToClientInput[] = []
  const errors: { message: string; metadata: Record<string, unknown> | undefined }[] = []
  const automatic = createNfeXmlAutomaticDelivery({
    documents: {
      listLiveTripDocumentIds: async ({ companyId, tripId }) => {
        if (options.listFails === true) throw new Error('boom com dado do cliente')
        expect({ companyId, tripId }).toEqual({ companyId: COMPANY_ID, tripId: TRIP_ID })
        return ['doc-1', 'doc-2', 'doc-3']
      },
    },
    logger: { error: (message, metadata) => errors.push({ message, metadata }) },
    send: async (input): Promise<SendNfeXmlToClientResult> => {
      sent.push(input)
      if (input.target.documentId === options.failOn) {
        throw new ApiError({ code: 'NFE_XML_SOMETHING', message: 'x', status: 409 })
      }
      return { documentId: input.target.documentId, requestId: 'r', results: [] }
    },
  })
  return { automatic, errors, sent }
}

describe('Envio automático do XML (spec 349 T2b)', () => {
  test('despacho: cada nota viva pela automação, com a chave do vínculo e sem destinatário escolhido', async () => {
    const { automatic, sent } = harness()
    await automatic.onTripDispatched({ companyId: COMPANY_ID, tripId: TRIP_ID })

    expect(sent.map((input) => input.target.documentId)).toEqual(['doc-1', 'doc-2', 'doc-3'])
    expect(sent[0]).toEqual({
      companyId: COMPANY_ID,
      correlationId: `nfe-xml-auto:dispatch:${TRIP_ID}`,
      idempotencyKey: 'nfe-xml-auto:doc-1',
      recipients: [],
      requester: { kind: 'automation' },
      resend: false,
      target: { documentId: 'doc-1', scope: 'trip', tripId: TRIP_ID },
    })
  })

  test('vínculo tardio: só as notas que entraram, sem repetir, mesma chave do despacho', async () => {
    const { automatic, sent } = harness()
    await automatic.onDocumentsLinked({
      companyId: COMPANY_ID,
      tripDocumentIds: ['doc-9', 'doc-9', 'doc-8'],
      tripId: TRIP_ID,
    })
    expect(sent.map((input) => input.idempotencyKey)).toEqual([
      nfeXmlAutomaticIdempotencyKey('doc-9'),
      nfeXmlAutomaticIdempotencyKey('doc-8'),
    ])
    expect(sent[0]?.correlationId).toBe(`nfe-xml-auto:late_link:${TRIP_ID}`)
  })

  test('falha de uma nota vai a log só com ids e código, e as outras seguem; nada sobe', async () => {
    const { automatic, errors, sent } = harness({ failOn: 'doc-2' })
    await automatic.onTripDispatched({ companyId: COMPANY_ID, tripId: TRIP_ID })

    expect(sent).toHaveLength(3)
    expect(errors).toEqual([
      {
        message: NFE_XML_AUTOMATIC_FAILED_LOG_EVENT,
        metadata: {
          companyId: COMPANY_ID,
          errorCode: 'NFE_XML_SOMETHING',
          trigger: 'dispatch',
          tripDocumentId: 'doc-2',
          tripId: TRIP_ID,
        },
      },
    ])
  })

  test('a leitura das notas falhando não sobe e não loga a mensagem do erro', async () => {
    const { automatic, errors, sent } = harness({ listFails: true })
    await automatic.onTripDispatched({ companyId: COMPANY_ID, tripId: TRIP_ID })
    expect(sent).toEqual([])
    expect(errors).toEqual([
      {
        message: NFE_XML_AUTOMATIC_FAILED_LOG_EVENT,
        metadata: {
          companyId: COMPANY_ID,
          errorCode: 'Error',
          trigger: 'dispatch',
          tripId: TRIP_ID,
        },
      },
    ])
    expect(JSON.stringify(errors)).not.toContain('cliente')
  })
})
