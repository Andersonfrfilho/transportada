/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1 (contrato, D3): a porta única do envio do XML ao cliente. O app, o painel, o bot e o envio automático só
 * chamam `SendNfeXmlToClient`; a T2 o implementa (destinatários de D5, anexo com hash, idempotência, limite, registro).
 */
import type {
  NfeXmlDeliveryAddressSource,
  NfeXmlDeliveryChannel,
  NfeXmlDeliveryOutcome,
  NfeXmlDeliveryReason,
  NfeXmlDeliveryStatus,
} from '../../shared/nfe-xml-delivery.constant.js'

/** Um destinatário pedido: um e-mail do cadastro do cliente, por id, ou um endereço digitado (que pode ser guardado). */
export type NfeXmlRecipientRequest =
  | Readonly<{ contactId: string; kind: 'contact' }>
  | Readonly<{ address: string; kind: 'address'; saveToClient: boolean }>
  /** T2: um e-mail digitado no override da parada (D2), pelo id da linha; o app nunca vê o endereço em claro. */
  | Readonly<{ kind: 'stop_recipient'; stopRecipientId: string }>
  /** T2: o `<dest><email>` da própria nota (D5). */
  | Readonly<{ kind: 'nfe_recipient' }>

/**
 * Quem pede e por onde. O motorista é a ficha do vínculo da conta, nunca um id do corpo; o escritório é o usuário do
 * contexto com `occurrences.resolve` (decisão do Anderson, 01/12).
 */
export type NfeXmlDeliveryRequester =
  | Readonly<{ channel: 'app' | 'whatsapp'; driverId: string; kind: 'driver'; userId: string }>
  | Readonly<{ kind: 'office'; userId: string }>
  /** D12 (T2b): o envio sozinho do despacho e do vínculo tardio. Sem usuário, canal `auto`. */
  | Readonly<{ kind: 'automation' }>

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
  /** Vazio = os destinatários padrão de D5 (parada → cadastro → nota); só a automação manda vazio. */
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
  /** Só o caso de uso põe: a mesma chave de idempotência devolveu o pedido guardado (as portas HTTP respondem 200). */
  replayed?: true
  results: readonly NfeXmlDeliveryRecipientResult[]
}>

export type SendNfeXmlToClient = (
  input: SendNfeXmlToClientInput,
) => Promise<SendNfeXmlToClientResult>

/** RF3/RF7: um destinatário que o app/painel pode escolher. O endereço só mascarado; a referência volta no POST. */
export type NfeXmlDeliveryRecipientOption = Readonly<{
  addressMasked: string
  contactId: null | string
  label: null | string
  nfeRecipient: boolean
  /** Está no primeiro grupo de D5 que tem e-mail (parada → cadastro → nota): é o que vai sem o motorista escolher. */
  preselected: boolean
  source: Exclude<NfeXmlDeliveryAddressSource, 'informed'>
  stopRecipientId: null | string
}>

export type NfeXmlDeliveryHistoryItem = Readonly<{
  addressMasked: null | string
  channel: NfeXmlDeliveryChannel
  deliveryId: string
  reason: NfeXmlDeliveryReason | null
  requestedAt: string
  sentAt: null | string
  status: NfeXmlDeliveryStatus
}>

/** RF3: o estado do envio de uma nota (GET). */
export type NfeXmlDeliveryState = Readonly<{
  clientHasRegistered: boolean
  dailyRemaining: number
  deliveries: readonly NfeXmlDeliveryHistoryItem[]
  documentId: string
  recipients: readonly NfeXmlDeliveryRecipientOption[]
  required: boolean
}>

export type ReadNfeXmlDeliveryStateInput = Readonly<{
  companyId: string
  /** O motorista alcança só a viagem atual dele; o escritório, a do caminho. */
  driverId: null | string
  target: NfeXmlDeliveryTarget
}>

export type ReadNfeXmlDeliveryState = (
  input: ReadNfeXmlDeliveryStateInput,
) => Promise<NfeXmlDeliveryState>
