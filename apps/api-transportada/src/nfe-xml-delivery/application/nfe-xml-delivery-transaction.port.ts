/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2: as leituras e escritas estreitas do envio do XML ao cliente. Cada método é uma leitura ou uma escrita
 * só; o que cada resultado significa (e qual erro vira) é do caso de uso. `execute` roda tudo numa transação: a
 * conversa, a mensagem, o outbox, o registro e o contato guardado comitam juntos, ou nenhum.
 */
import type { NfeDocumentStatus } from '../../database/nfe.schema.js'
import type {
  NfeXmlDeliveryAddressSource,
  NfeXmlDeliveryChannel,
  NfeXmlDeliveryReason,
  NfeXmlDeliveryRequesterKind,
  NfeXmlDeliveryStatus,
} from '../../shared/nfe-xml-delivery.constant.js'
import type { NfeXmlDeliveryAttempt } from '../domain/nfe-xml-delivery.policy.js'
import type { NfeXmlMailTemplate } from '../domain/nfe-xml-mail.policy.js'
import type { SendNfeXmlToClientResult } from './nfe-xml-delivery.port.js'

/** O vínculo da nota com a viagem, com o que o envio precisa da nota e do XML guardado. */
export type NfeXmlDocumentFacts = Readonly<{
  accessKey: string
  emitterName: string
  issuedAt: Date
  nfeDocumentId: string
  nfeStatus: NfeDocumentStatus
  number: string
  /** `<dest><email>` da nota, quando veio. */
  recipientEmail: null | string
  /** O CNPJ/CPF do destinatário da nota: é por ele que o cadastro do cliente de entrega é achado. */
  recipientTaxId: null | string
  releasedAt: Date | null
  stopId: null | string
  totalValue: string
  tripDocumentId: string
  tripId: string
  /** O objeto do XML no storage existe e não foi expurgado. */
  xmlAvailable: boolean
  xmlSha256: string
  xmlSizeBytes: number
}>

export type NfeXmlClientFacts = Readonly<{ needsNfeXml: boolean; taxId: string }>

export type NfeXmlClientEmail = Readonly<{ address: string; id: string; label: string }>

/** Uma linha do override da parada, com o endereço já resolvido (contato do cadastro ou digitado na rota). */
export type NfeXmlStopRecipient = Readonly<{
  address: string
  contactId: null | string
  id: string
  label: null | string
}>

export type NfeXmlStopFacts = Readonly<{
  nfeXmlRequired: boolean | null
  recipients: readonly NfeXmlStopRecipient[]
}>

export type NfeXmlMailSettings = Readonly<{
  id: string
  senderAddress: string
  sendingVerifiedAt: Date | null
}>

export type NfeXmlDeliveryRecord = NfeXmlDeliveryAttempt &
  Readonly<{
    address: null | string
    channel: NfeXmlDeliveryChannel
    createdAt: Date
    reason: NfeXmlDeliveryReason | null
    sentAt: Date | null
  }>

export type RecordNfeXmlDeliveryInput = Readonly<{
  address: null | string
  addressSource: NfeXmlDeliveryAddressSource | null
  attempt: number
  channel: NfeXmlDeliveryChannel
  companyId: string
  contactId: null | string
  deliveryKey: string
  id: string
  mailMessageId: null | string
  nfeDocumentId: string
  reason: NfeXmlDeliveryReason | null
  requestId: string
  requestedByUserId: null | string
  requesterKind: NfeXmlDeliveryRequesterKind
  status: Extract<NfeXmlDeliveryStatus, 'queued' | 'skipped'>
  stopId: null | string
  tripDocumentId: string
  tripId: string
  xmlSha256: string
}>

export type RecordNfeXmlMailInput = Readonly<{
  actorUserId: null | string
  bodyHtml: string
  bodyText: string
  companyId: string
  correlationId: string
  fromAddress: string
  subject: string
  templateKey: string
  templateVersion: number
  /** Uma conversa por destinatário: `subject_id` = id do registro do envio. */
  threadId: string
  toAddress: string
}>

export type NfeXmlIdempotencyRecord = Readonly<{
  fingerprint: string
  response: SendNfeXmlToClientResult
}>

export type NfeXmlDeliveryTransactionPort = {
  /**
   * O vínculo com a nota. Com `lock`, trava o vínculo (`FOR UPDATE`): dois toques na mesma nota se enfileiram, e o
   * segundo vê o primeiro. A leitura do estado não trava.
   */
  findDocument(params: {
    readonly companyId: string
    readonly lock: boolean
    readonly tripDocumentId: string
  }): Promise<NfeXmlDocumentFacts | null>
  findStop(params: {
    readonly companyId: string
    readonly stopId: string
  }): Promise<NfeXmlStopFacts | null>
  findClient(params: {
    readonly companyId: string
    readonly taxId: string
  }): Promise<NfeXmlClientFacts | null>
  /** Os e-mails `nfe_xml` do cliente (canal e-mail), na ordem do cadastro. */
  listClientNfeXmlEmails(params: {
    readonly companyId: string
    readonly taxId: string
  }): Promise<readonly NfeXmlClientEmail[]>
  /** Um e-mail do cliente por id, em qualquer tipo, só canal e-mail; `null` quando não é do cliente. */
  findClientEmail(params: {
    readonly companyId: string
    readonly contactId: string
    readonly taxId: string
  }): Promise<NfeXmlClientEmail | null>
  /** Guarda o endereço como `nfe_xml` do cliente (com `audit_logs`); já guardado devolve o id que existe. */
  saveClientNfeXmlEmail(params: {
    readonly actorUserId: string
    readonly address: string
    readonly authorKind: 'driver' | 'office'
    readonly companyId: string
    readonly correlationId: string
    readonly taxId: string
  }): Promise<string>
  /** As tentativas desta nota, todas (o caso de uso agrupa pela chave base). Do mais novo ao mais velho. */
  listDeliveries(params: {
    readonly companyId: string
    readonly nfeDocumentId: string
  }): Promise<readonly NfeXmlDeliveryRecord[]>
  /** D7: os pedidos desta nota que puseram alguma linha na fila desde `since` (início do dia de Brasília). */
  countRequestsSince(params: {
    readonly companyId: string
    readonly nfeDocumentId: string
    readonly since: Date
  }): Promise<number>
  findMailSettings(params: { readonly companyId: string }): Promise<NfeXmlMailSettings | undefined>
  /** A versão ativa mais alta do modelo `nfe.xml-cliente` (e-mail, pt-BR) desta empresa. */
  findMailTemplate(params: { readonly companyId: string }): Promise<NfeXmlMailTemplate | undefined>
  findCarrierName(params: { readonly companyId: string }): Promise<string>
  /** O primeiro e-mail de contato da empresa; sem e-mail, o primeiro telefone; sem nada, vazio. */
  findOfficeContact(params: { readonly companyId: string }): Promise<string>
  /** O nome do motorista pedido; sem ele, o do motorista principal da viagem; sem nenhum, vazio. */
  findDriverName(params: {
    readonly companyId: string
    readonly driverId: null | string
    readonly tripId: string
  }): Promise<string>
  recordMail(params: RecordNfeXmlMailInput): Promise<{ readonly messageId: string }>
  recordDelivery(params: RecordNfeXmlDeliveryInput): Promise<{ readonly createdAt: Date }>
  findIdempotency(params: {
    readonly companyId: string
    readonly idempotencyKey: string
  }): Promise<NfeXmlIdempotencyRecord | null>
  saveIdempotency(params: {
    readonly companyId: string
    readonly fingerprint: string
    readonly idempotencyKey: string
    readonly response: SendNfeXmlToClientResult
  }): Promise<void>
}

export type NfeXmlDeliveryUnitOfWorkPort = {
  execute<TResult>(
    operation: (transaction: NfeXmlDeliveryTransactionPort) => Promise<TResult>,
  ): Promise<TResult>
}
