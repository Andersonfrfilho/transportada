/* Copyright (c) 2026 Ada Technology. MIT License. */

/** ⚠️ Cópia por valor do contrato da spec 349 (T1/T2): o bundle não importa código da API. */
export const NFE_XML_DELIVERY_PATH = (documentId: string): string =>
  `/me/trips/current/documents/${documentId}/nfe-xml-delivery`

export const NFE_XML_DELIVERY_STATUSES = ['failed', 'queued', 'sent', 'skipped'] as const
export type NfeXmlDeliveryStatus = (typeof NFE_XML_DELIVERY_STATUSES)[number]

export const NFE_XML_OUTCOMES = ['already_sent', 'queued', 'skipped'] as const
export type NfeXmlOutcome = (typeof NFE_XML_OUTCOMES)[number]

/** Os motivos fechados do `failed`/`skipped` (a frase de cada um mora no locale; desconhecido vira `generic`). */
export const NFE_XML_REASONS = [
  'no_recipient',
  'xml_unavailable',
  'attachment_too_large',
  'mail_not_ready',
  'recipient_not_allowed',
  'document_not_authorized',
  'send_failed',
  'bounced',
] as const
export type NfeXmlReason = (typeof NFE_XML_REASONS)[number]

export type NfeXmlRecipientSource = 'client' | 'nfe' | 'stop'

/** Um destinatário oferecido pela API: o endereço só chega mascarado e é devolvido por referência. */
export type NfeXmlRecipientOption = Readonly<{
  addressMasked: string
  contactId: null | string
  label: null | string
  nfeRecipient: boolean
  preselected: boolean
  source: NfeXmlRecipientSource
  stopRecipientId: null | string
}>

export type NfeXmlDelivery = Readonly<{
  addressMasked: null | string
  channel: string
  deliveryId: string
  reason: null | string
  requestedAt: string
  sentAt: null | string
  status: NfeXmlDeliveryStatus
}>

/** O que o `GET` devolve: quem recebe por padrão, se o cliente já tem e-mail guardado e o que já saiu. */
export type NfeXmlState = Readonly<{
  clientHasRegistered: boolean
  dailyRemaining: number
  deliveries: readonly NfeXmlDelivery[]
  recipients: readonly NfeXmlRecipientOption[]
  required: boolean
}>

export type NfeXmlRecipientRef =
  | Readonly<{ address: string; saveToClient: boolean }>
  | Readonly<{ contactId: string }>
  | Readonly<{ nfeRecipient: true }>
  | Readonly<{ stopRecipientId: string }>

export type NfeXmlSendRequest = Readonly<{
  documentId: string
  idempotencyKey: string
  recipients: readonly NfeXmlRecipientRef[]
  resend: boolean
}>

export type NfeXmlResult = Readonly<{
  addressMasked: string
  outcome: NfeXmlOutcome
  reason: null | string
  requestedAt: string
}>

export type NfeXmlOutcomeResponse = Readonly<{ results: readonly NfeXmlResult[] }>

/** O envio que espera rede: a `idempotencyKey` é a mesma de toda tentativa, então a fila não duplica. */
export type NfeXmlOutboxItem = Readonly<{
  attempts: number
  createdAt: string
  lastAttemptAt?: string | undefined
  ownerKey: string
  request: NfeXmlSendRequest
  state: 'failed' | 'queued'
}>

export type NfeXmlOutboxStore = Readonly<{
  put: (item: NfeXmlOutboxItem) => Promise<void>
  readAll: () => Promise<readonly NfeXmlOutboxItem[]>
  remove: (idempotencyKey: string) => Promise<void>
}>
