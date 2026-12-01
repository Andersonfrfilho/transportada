/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1 (contrato, D3): a porta única do envio do XML ao cliente. O app, o painel, o bot e o envio automático só
 * chamam `SendNfeXmlToClient`; a T2 o implementa (destinatários de D5, anexo com hash, idempotência, limite, registro).
 */
import type {
  NfeXmlDeliveryAddressSource,
  NfeXmlDeliveryOutcome,
  NfeXmlDeliveryReason,
} from '../../shared/nfe-xml-delivery.constant.js'

/** Um destinatário pedido: um e-mail do cadastro do cliente, por id, ou um endereço digitado (que pode ser guardado). */
export type NfeXmlRecipientRequest =
  | Readonly<{ contactId: string; kind: 'contact' }>
  | Readonly<{ address: string; kind: 'address'; saveToClient: boolean }>

/**
 * Quem pede e por onde. O motorista é a ficha do vínculo da conta, nunca um id do corpo; o escritório é o usuário do
 * contexto com `occurrences.resolve` (decisão do Anderson, 01/12).
 */
export type NfeXmlDeliveryRequester =
  | Readonly<{ channel: 'app' | 'whatsapp'; driverId: string; kind: 'driver'; userId: string }>
  | Readonly<{ kind: 'office'; userId: string }>

/**
 * A nota pedida. `documentId` é sempre `trip_documents.id` (o vínculo, que aponta nota e parada), nunca
 * `nfe_documents.id`. O motorista alcança só a viagem atual dele; o escritório, a viagem do caminho.
 */
export type NfeXmlDeliveryTarget =
  | Readonly<{ documentId: string; scope: 'driver_current_trip' }>
  | Readonly<{ documentId: string; scope: 'trip'; tripId: string }>

export type SendNfeXmlToClientInput = Readonly<{
  companyId: string
  correlationId: string
  /** A chave do pedido inteiro (o toque); a de cada destinatário é derivada pela política (D7). */
  idempotencyKey: string
  recipients: readonly NfeXmlRecipientRequest[]
  requester: NfeXmlDeliveryRequester
  /** "Enviar de novo" explícito: reenvia a quem já recebeu. Sem ele, quem já recebeu volta `already_sent`. */
  resend: boolean
  target: NfeXmlDeliveryTarget
}>

/** O resultado de um destinatário. Endereço só mascarado (`maskEmailAddress`). */
export type NfeXmlDeliveryRecipientResult = Readonly<{
  addressMasked: string
  addressSource: NfeXmlDeliveryAddressSource
  contactId: null | string
  deliveryId: string
  outcome: NfeXmlDeliveryOutcome
  reason: NfeXmlDeliveryReason | null
  /** Quando entrou na fila (ou, no `already_sent`, quando a tentativa anterior entrou). ISO 8601. */
  requestedAt: string
}>

export type SendNfeXmlToClientResult = Readonly<{
  documentId: string
  requestId: string
  results: readonly NfeXmlDeliveryRecipientResult[]
}>

export type SendNfeXmlToClient = (
  input: SendNfeXmlToClientInput,
) => Promise<SendNfeXmlToClientResult>
