/* Copyright (c) 2026 Ada Technology. MIT License. */
import { DRIVER_CONVERSATION_ERROR } from '@/modules/conversation/shared/driverConversation.constant'
import {
  DriverConversationRequestError,
  type DriverConversationHttp,
} from '@/modules/conversation/shared/driverConversationsHttp.service'

import {
  NFE_XML_DELIVERY_PATH,
  NFE_XML_DELIVERY_STATUSES,
  NFE_XML_OUTCOMES,
  type NfeXmlDelivery,
  type NfeXmlOutcome,
  type NfeXmlOutcomeResponse,
  type NfeXmlRecipientOption,
  type NfeXmlSendRequest,
  type NfeXmlState,
} from './nfeXml.types'

export type NfeXmlApi = Readonly<{
  read: (documentId: string) => Promise<NfeXmlState>
  send: (request: NfeXmlSendRequest) => Promise<NfeXmlOutcomeResponse>
}>

function invalidResponse(): never {
  throw new DriverConversationRequestError(DRIVER_CONVERSATION_ERROR.RESPONSE_INVALID)
}

function readData(payload: unknown): Readonly<Record<string, unknown>> {
  if (typeof payload !== 'object' || payload === null || !('data' in payload)) invalidResponse()
  const { data } = payload
  if (typeof data !== 'object' || data === null) invalidResponse()
  return data as Readonly<Record<string, unknown>>
}

function readNullableText(value: unknown): null | string {
  return typeof value === 'string' ? value : null
}

function toRecipient(entry: unknown): NfeXmlRecipientOption | undefined {
  if (typeof entry !== 'object' || entry === null) return undefined
  const item = entry as Readonly<Record<string, unknown>>
  const { source } = item
  if (typeof item.addressMasked !== 'string') return undefined
  if (source !== 'client' && source !== 'nfe' && source !== 'stop') return undefined
  const contactId = readNullableText(item.contactId)
  const stopRecipientId = readNullableText(item.stopRecipientId)
  const nfeRecipient = item.nfeRecipient === true
  // Sem nenhuma referência o POST não consegue apontar o destinatário: a opção não serve.
  if (contactId === null && stopRecipientId === null && !nfeRecipient) return undefined
  return {
    addressMasked: item.addressMasked,
    contactId,
    label: readNullableText(item.label),
    nfeRecipient,
    preselected: item.preselected === true,
    source,
    stopRecipientId,
  }
}

/** Descarta o item malformado: o estado é leitura, e um item ruim não derruba a folha. */
export function parseNfeXmlDeliveries(value: unknown): readonly NfeXmlDelivery[] {
  if (!Array.isArray(value)) return []
  const deliveries: NfeXmlDelivery[] = []
  for (const entry of value as readonly unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue
    const item = entry as Readonly<Record<string, unknown>>
    const status = NFE_XML_DELIVERY_STATUSES.find((known) => known === item.status)
    if (typeof item.deliveryId !== 'string' || status === undefined) continue
    if (typeof item.requestedAt !== 'string') continue
    deliveries.push({
      addressMasked: readNullableText(item.addressMasked),
      channel: typeof item.channel === 'string' ? item.channel : 'app',
      deliveryId: item.deliveryId,
      reason: readNullableText(item.reason),
      requestedAt: item.requestedAt,
      sentAt: readNullableText(item.sentAt),
      status,
    })
  }
  return deliveries
}

export function parseNfeXmlState(payload: unknown): NfeXmlState {
  const data = readData(payload)
  if (!Array.isArray(data.recipients)) invalidResponse()
  return {
    clientHasRegistered: data.clientHasRegistered === true,
    dailyRemaining: typeof data.dailyRemaining === 'number' ? data.dailyRemaining : 0,
    deliveries: parseNfeXmlDeliveries(data.deliveries),
    recipients: (data.recipients as readonly unknown[]).flatMap(
      (entry) => toRecipient(entry) ?? [],
    ),
    required: data.required === true,
  }
}

function isOutcome(value: unknown): value is NfeXmlOutcome {
  return (NFE_XML_OUTCOMES as readonly unknown[]).includes(value)
}

export function parseNfeXmlOutcome(payload: unknown): NfeXmlOutcomeResponse {
  const data = readData(payload)
  if (!Array.isArray(data.results)) invalidResponse()
  return {
    results: (data.results as readonly unknown[]).map((entry) => {
      const result = entry as Readonly<Record<string, unknown>>
      if (typeof result.addressMasked !== 'string' || !isOutcome(result.outcome)) invalidResponse()
      return {
        addressMasked: result.addressMasked,
        outcome: result.outcome,
        reason: readNullableText(result.reason),
        requestedAt: typeof result.requestedAt === 'string' ? result.requestedAt : '',
      }
    }),
  }
}

export function createNfeXmlApi(http: DriverConversationHttp): NfeXmlApi {
  return {
    async read(documentId) {
      return parseNfeXmlState(await http.getJson(NFE_XML_DELIVERY_PATH(documentId)))
    },
    async send(request) {
      return parseNfeXmlOutcome(
        await http.postJson(NFE_XML_DELIVERY_PATH(request.documentId), {
          body: {
            idempotencyKey: request.idempotencyKey,
            recipients: request.recipients,
            ...(request.resend ? { resend: true } : {}),
          },
        }),
      )
    },
  }
}
