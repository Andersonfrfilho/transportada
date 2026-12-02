/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2 (D3–D8): o envio do XML da NF-e ao cliente de entrega. App, painel, bot e o envio automático (T2b) chamam
 * só este caso de uso. Tudo numa transação (o vínculo travado serializa dois toques na mesma nota):
 *
 * 1. **Quem pode (D4, CA07):** o motorista só alcança nota viva da viagem atual dele; o escritório, nota da viagem do
 *    caminho. Nota cancelada/denegada é 409 para quem pede e `skipped` (`document_not_authorized`) para a automação.
 * 2. **Destinatários (D5):** os escolhidos (contato do cliente, e-mail da parada, e-mail da nota ou digitado, que pode ser
 *    guardado como `nfe_xml`); sem escolha (só a automação), o primeiro grupo de D5 que tem e-mail.
 * 3. **Idempotência e limite (D7, CA06):** a chave é por (nota, endereço); repetir devolve `already_sent`; o teto diário
 *    vale só para pedido que põe alguma coisa na fila.
 * 4. **Envio (D3, D8):** um e-mail por endereço, cada um na sua conversa `nfe_xml_delivery`, com o modelo
 *    `nfe.xml-cliente`; o anexo é o XML guardado, que o worker confere contra `xml_sha256` antes de mandar. Sem modelo,
 *    sem domínio verificado, sem XML ou XML grande demais: `skipped` com motivo, nada na fila (D6: nunca silencioso).
 *
 * Endereço em claro só no banco: o resultado, o registro de idempotência e o log levam `maskEmailAddress`.
 */
import { CONVERSATION_ATTACHMENT_LIMITS } from '../../occurrence-conversation/domain/conversation-attachment.policy.js'
import { startOfBrasiliaDay } from '../../occurrence-conversation/application/forward-contractor-reply-by-whatsapp.use-case.js'
import { resolveMailSendReadiness } from '../../contractor-mail/domain/mail-send-readiness.policy.js'
import { maskEmailAddress } from '../../shared/email-address-mask.policy.js'
import {
  NFE_XML_DELIVERY_MAX_RECIPIENTS,
  type NfeXmlDeliveryAddressSource,
  type NfeXmlDeliveryChannel,
  type NfeXmlDeliveryReason,
  type NfeXmlDeliveryRequesterKind,
} from '../../shared/nfe-xml-delivery.constant.js'
import {
  NfeXmlClientNotFoundError,
  NfeXmlDocumentNotFoundError,
  NfeXmlIdempotencyKeyReusedError,
  NfeXmlRecipientNotFoundError,
} from '../domain/nfe-xml-delivery.error.js'
import {
  assertDriverReachesDocument,
  assertNfeXmlDailyLimit,
  assertNfeXmlDocumentSendable,
  deriveNfeXmlDeliveryBaseKey,
  isNfeXmlDocumentSendable,
  normalizeNfeXmlAddressKey,
  planNfeXmlRecipient,
  type NfeXmlRecipientPlan,
} from '../domain/nfe-xml-delivery.policy.js'
import {
  isNfeXmlMailTemplateUsable,
  renderNfeXmlMailFor,
  type NfeXmlMailTemplate,
} from '../domain/nfe-xml-mail.policy.js'
import type {
  NfeXmlDeliveryRecord,
  NfeXmlDeliveryTransactionPort,
  NfeXmlDeliveryUnitOfWorkPort,
  NfeXmlDocumentFacts,
  NfeXmlMailSettings,
} from './nfe-xml-delivery-transaction.port.js'
import type {
  NfeXmlDeliveryRecipientResult,
  NfeXmlDeliveryRequester,
  NfeXmlRecipientRequest,
  SendNfeXmlToClient,
  SendNfeXmlToClientInput,
  SendNfeXmlToClientResult,
} from './nfe-xml-delivery.port.js'
import { resolveDefaultNfeXmlRecipients } from './nfe-xml-recipients.service.js'

const ENCODER = new TextEncoder()
const XML_MAX_BYTES = CONVERSATION_ATTACHMENT_LIMITS.email.document

export type NfeXmlDeliveryDependencies = Readonly<{
  clock: () => Date
  /** A viagem atual do motorista (`readCurrent`): a que os toques de campo alcançam. */
  findCurrentTripId: (input: {
    readonly companyId: string
    readonly driverId: string
  }) => Promise<null | string>
  newId: () => string
  unitOfWork: NfeXmlDeliveryUnitOfWorkPort
}>

type ResolvedRecipient = Readonly<{
  address: string
  contactId: null | string
  source: NfeXmlDeliveryAddressSource
}>

type Requester = Readonly<{
  actorUserId: null | string
  channel: NfeXmlDeliveryChannel
  driverId: null | string
  kind: NfeXmlDeliveryRequesterKind
}>

function describeRequester(requester: NfeXmlDeliveryRequester): Requester {
  if (requester.kind === 'driver') {
    return {
      actorUserId: requester.userId,
      channel: requester.channel,
      driverId: requester.driverId,
      kind: 'driver',
    }
  }
  if (requester.kind === 'office') {
    return { actorUserId: requester.userId, channel: 'panel', driverId: null, kind: 'office' }
  }
  return { actorUserId: null, channel: 'auto', driverId: null, kind: 'automation' }
}

/** A impressão digital do pedido (a mesma chave com outro pedido é 409). O endereço entra só como hash. */
async function fingerprintOf(input: SendNfeXmlToClientInput): Promise<string> {
  const recipients = input.recipients
    .map((recipient) => {
      if (recipient.kind === 'contact') return `contact:${recipient.contactId}`
      if (recipient.kind === 'stop_recipient') return `stop:${recipient.stopRecipientId}`
      if (recipient.kind === 'nfe_recipient') return 'nfe'
      return `address:${normalizeNfeXmlAddressKey(recipient.address)}:${String(recipient.saveToClient)}`
    })
    .sort()
  const target =
    input.target.scope === 'trip'
      ? `trip:${input.target.tripId}:${input.target.documentId}`
      : `current:${input.target.documentId}`
  const payload = JSON.stringify([
    input.companyId,
    input.requester.kind,
    target,
    recipients,
    input.resend,
  ])
  const digest = await crypto.subtle.digest('SHA-256', ENCODER.encode(payload))
  return Buffer.from(digest).toString('hex')
}

/**
 * O vínculo pedido, já com a regra de alcance. Nota de outra viagem, de outra empresa ou inexistente respondem igual
 * (404, BOLA). O escritório alcança nota solta da viagem (o histórico do envio continua valendo, D4); o motorista não.
 */
export async function reachNfeXmlDocument(params: {
  readonly companyId: string
  readonly currentTripId: () => Promise<null | string>
  readonly lock: boolean
  readonly target: SendNfeXmlToClientInput['target']
  readonly transaction: NfeXmlDeliveryTransactionPort
}): Promise<NfeXmlDocumentFacts> {
  const { companyId, target, transaction } = params
  const document = await transaction.findDocument({
    companyId,
    lock: params.lock,
    tripDocumentId: target.documentId,
  })
  if (target.scope === 'driver_current_trip') {
    assertDriverReachesDocument({ currentTripId: await params.currentTripId(), document })
    return document as NfeXmlDocumentFacts
  }
  if (document === null || document.tripId !== target.tripId) {
    throw new NfeXmlDocumentNotFoundError()
  }
  return document
}

async function resolveRequestedRecipients(params: {
  readonly actorUserId: null | string
  readonly companyId: string
  readonly correlationId: string
  readonly document: NfeXmlDocumentFacts
  readonly requesterKind: NfeXmlDeliveryRequesterKind
  readonly requests: readonly NfeXmlRecipientRequest[]
  readonly transaction: NfeXmlDeliveryTransactionPort
}): Promise<readonly ResolvedRecipient[]> {
  const { companyId, document, transaction } = params
  const stop =
    document.stopId === null
      ? null
      : await transaction.findStop({ companyId, stopId: document.stopId })
  const stopRecipients = stop?.recipients ?? []
  const stopContactIds = new Set(
    stopRecipients.flatMap((recipient) =>
      recipient.contactId === null ? [] : [recipient.contactId],
    ),
  )
  const resolved: ResolvedRecipient[] = []
  for (const [index, request] of params.requests.entries()) {
    if (request.kind === 'contact') {
      const email =
        document.recipientTaxId === null
          ? null
          : await transaction.findClientEmail({
              companyId,
              contactId: request.contactId,
              taxId: document.recipientTaxId,
            })
      if (email === null) throw new NfeXmlRecipientNotFoundError(index, 'contactId')
      resolved.push({
        address: email.address,
        contactId: email.id,
        source: stopContactIds.has(email.id) ? 'stop' : 'client',
      })
      continue
    }
    if (request.kind === 'stop_recipient') {
      const found = stopRecipients.find((recipient) => recipient.id === request.stopRecipientId)
      if (found === undefined) throw new NfeXmlRecipientNotFoundError(index, 'stopRecipientId')
      resolved.push({ address: found.address, contactId: found.contactId, source: 'stop' })
      continue
    }
    if (request.kind === 'nfe_recipient') {
      if (document.recipientEmail === null) {
        throw new NfeXmlRecipientNotFoundError(index, 'nfeRecipient')
      }
      resolved.push({ address: document.recipientEmail, contactId: null, source: 'nfe' })
      continue
    }
    let contactId: null | string = null
    if (request.saveToClient && params.actorUserId !== null) {
      if (document.recipientTaxId === null) throw new NfeXmlClientNotFoundError()
      const client = await transaction.findClient({ companyId, taxId: document.recipientTaxId })
      if (client === null) throw new NfeXmlClientNotFoundError()
      contactId = await transaction.saveClientNfeXmlEmail({
        actorUserId: params.actorUserId,
        address: request.address,
        authorKind: params.requesterKind === 'driver' ? 'driver' : 'office',
        companyId,
        correlationId: params.correlationId,
        taxId: client.taxId,
      })
    }
    resolved.push({ address: request.address, contactId, source: 'informed' })
  }
  return dedupeByAddress(resolved)
}

function dedupeByAddress(recipients: readonly ResolvedRecipient[]): readonly ResolvedRecipient[] {
  const seen = new Set<string>()
  return recipients.filter((recipient) => {
    const key = normalizeNfeXmlAddressKey(recipient.address)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function attemptsByBaseKey(
  deliveries: readonly NfeXmlDeliveryRecord[],
  baseKey: string,
): readonly NfeXmlDeliveryRecord[] {
  return deliveries.filter(
    (delivery) =>
      delivery.deliveryKey === baseKey || delivery.deliveryKey.startsWith(`${baseKey}:`),
  )
}

/** Por que nada pode ir para a fila agora, ou `null` quando pode. A ordem é a do que o escritório conserta primeiro. */
function blockingReason(params: {
  readonly document: NfeXmlDocumentFacts
  readonly settings: NfeXmlMailSettings | undefined
  readonly template: NfeXmlMailTemplate | undefined
}): NfeXmlDeliveryReason | null {
  const { document } = params
  if (!isNfeXmlDocumentSendable(document.nfeStatus)) return 'document_not_authorized'
  if (!document.xmlAvailable) return 'xml_unavailable'
  if (document.xmlSizeBytes > XML_MAX_BYTES) return 'attachment_too_large'
  const readiness = resolveMailSendReadiness({
    settings: params.settings,
    template: isNfeXmlMailTemplateUsable(params.template) ? { id: 'nfe.xml-cliente' } : null,
  })
  return readiness.ready ? null : 'mail_not_ready'
}

async function executeSend(params: {
  readonly dependencies: NfeXmlDeliveryDependencies
  readonly input: SendNfeXmlToClientInput
  readonly transaction: NfeXmlDeliveryTransactionPort
}): Promise<SendNfeXmlToClientResult> {
  const { dependencies, input, transaction } = params
  const { companyId } = input
  const requester = describeRequester(input.requester)

  const fingerprint = await fingerprintOf(input)
  const replay = await transaction.findIdempotency({
    companyId,
    idempotencyKey: input.idempotencyKey,
  })
  if (replay !== null) {
    if (replay.fingerprint !== fingerprint) throw new NfeXmlIdempotencyKeyReusedError()
    return { ...replay.response, replayed: true }
  }

  const document = await reachNfeXmlDocument({
    companyId,
    currentTripId: () =>
      requester.driverId === null
        ? Promise.resolve(null)
        : dependencies.findCurrentTripId({ companyId, driverId: requester.driverId }),
    lock: true,
    target: input.target,
    transaction,
  })
  /** CA07: quem pede é recusado com a nota cancelada/denegada; a automação registra o `skipped` (D12). */
  if (requester.kind !== 'automation') assertNfeXmlDocumentSendable(document.nfeStatus)

  const defaults =
    input.recipients.length === 0
      ? await resolveDefaultNfeXmlRecipients({ companyId, document, transaction })
      : null
  /**
   * T2b (D12): a automação só age na nota viva de parada marcada ("precisa do XML", override da parada ou cadastro).
   * Fora disso não é "não enviado": não havia o que enviar. Nada é gravado, nem a idempotência, para um vínculo
   * futuro (nota que volta, parada marcada depois) ainda poder decidir.
   */
  if (
    requester.kind === 'automation' &&
    (document.releasedAt !== null || defaults === null || !defaults.required)
  ) {
    return { documentId: document.tripDocumentId, requestId: dependencies.newId(), results: [] }
  }

  const recipients =
    defaults !== null
      ? defaults.preselected.slice(0, NFE_XML_DELIVERY_MAX_RECIPIENTS)
      : await resolveRequestedRecipients({
          actorUserId: requester.actorUserId,
          companyId,
          correlationId: input.correlationId,
          document,
          requesterKind: requester.kind,
          requests: input.recipients,
          transaction,
        })

  const requestId = dependencies.newId()
  const now = dependencies.clock()
  const base = {
    channel: requester.channel,
    companyId,
    nfeDocumentId: document.nfeDocumentId,
    requestId,
    requestedByUserId: requester.actorUserId,
    requesterKind: requester.kind,
    stopId: document.stopId,
    tripDocumentId: document.tripDocumentId,
    tripId: document.tripId,
    xmlSha256: document.xmlSha256,
  } as const

  if (recipients.length === 0) {
    /** D12: a automação sem e-mail nenhum registra o "não enviado" com motivo, uma linha sem endereço. */
    const deliveryId = dependencies.newId()
    const recorded = await transaction.recordDelivery({
      ...base,
      address: null,
      addressSource: null,
      attempt: 0,
      contactId: null,
      deliveryKey: `nfe-xml:${document.nfeDocumentId}:none:${requestId}`,
      id: deliveryId,
      mailMessageId: null,
      reason: 'no_recipient',
      status: 'skipped',
    })
    const response: SendNfeXmlToClientResult = {
      documentId: document.tripDocumentId,
      requestId,
      results: [
        {
          addressMasked: '',
          addressSource: 'client',
          contactId: null,
          deliveryId,
          outcome: 'skipped',
          reason: 'no_recipient',
          requestedAt: recorded.createdAt.toISOString(),
        },
      ],
    }
    await transaction.saveIdempotency({
      companyId,
      fingerprint,
      idempotencyKey: input.idempotencyKey,
      response,
    })
    return response
  }

  const deliveries = await transaction.listDeliveries({
    companyId,
    nfeDocumentId: document.nfeDocumentId,
  })
  const planned = recipients.map((recipient) => {
    const baseKey = deriveNfeXmlDeliveryBaseKey({
      address: recipient.address,
      nfeDocumentId: document.nfeDocumentId,
    })
    const plan: NfeXmlRecipientPlan = planNfeXmlRecipient({
      attempts: attemptsByBaseKey(deliveries, baseKey),
      baseKey,
      resend: input.resend,
    })
    return { plan, recipient }
  })

  const settings = await transaction.findMailSettings({ companyId })
  const template = await transaction.findMailTemplate({ companyId })
  const reason = blockingReason({ document, settings, template })
  const sendsSomething = reason === null && planned.some(({ plan }) => plan.kind === 'send')
  assertNfeXmlDailyLimit({
    requestsToday: sendsSomething
      ? await transaction.countRequestsSince({
          companyId,
          nfeDocumentId: document.nfeDocumentId,
          since: startOfBrasiliaDay(now),
        })
      : 0,
    sendsSomething,
  })

  const mail =
    sendsSomething && settings !== undefined && template !== undefined
      ? renderNfeXmlMailFor({
          template,
          facts: {
            accessKey: document.accessKey,
            carrierName: await transaction.findCarrierName({ companyId }),
            driverName: await transaction.findDriverName({
              companyId,
              driverId: requester.driverId,
              tripId: document.tripId,
            }),
            emitterName: document.emitterName,
            number: document.number,
            officeContact: await transaction.findOfficeContact({ companyId }),
            sentAt: now,
            totalValue: document.totalValue,
          },
        })
      : null

  const results: NfeXmlDeliveryRecipientResult[] = []
  for (const { plan, recipient } of planned) {
    const addressMasked = maskEmailAddress(recipient.address)
    if (plan.kind === 'already_sent') {
      const previous = deliveries.find((delivery) => delivery.id === plan.previous.id)
      results.push({
        addressMasked,
        addressSource: recipient.source,
        contactId: recipient.contactId,
        deliveryId: plan.previous.id,
        outcome: 'already_sent',
        reason: null,
        requestedAt: (previous?.createdAt ?? now).toISOString(),
      })
      continue
    }
    const deliveryId = dependencies.newId()
    let mailMessageId: null | string = null
    if (reason === null && mail !== null && settings !== undefined && template !== undefined) {
      const recorded = await transaction.recordMail({
        actorUserId: requester.actorUserId,
        bodyHtml: mail.html,
        bodyText: mail.text,
        companyId,
        correlationId: input.correlationId,
        fromAddress: settings.senderAddress,
        subject: mail.subject,
        templateKey: template.key,
        templateVersion: template.version,
        threadId: deliveryId,
        toAddress: recipient.address,
      })
      mailMessageId = recorded.messageId
    }
    const recorded = await transaction.recordDelivery({
      ...base,
      address: recipient.address,
      addressSource: recipient.source,
      attempt: plan.attempt,
      contactId: recipient.contactId,
      deliveryKey: plan.deliveryKey,
      id: deliveryId,
      mailMessageId,
      reason,
      status: reason === null ? 'queued' : 'skipped',
    })
    results.push({
      addressMasked,
      addressSource: recipient.source,
      contactId: recipient.contactId,
      deliveryId,
      outcome: reason === null ? 'queued' : 'skipped',
      reason,
      requestedAt: recorded.createdAt.toISOString(),
    })
  }

  const response: SendNfeXmlToClientResult = {
    documentId: document.tripDocumentId,
    requestId,
    results,
  }
  await transaction.saveIdempotency({
    companyId,
    fingerprint,
    idempotencyKey: input.idempotencyKey,
    response,
  })
  return response
}

export function createSendNfeXmlToClientUseCase(
  dependencies: NfeXmlDeliveryDependencies,
): SendNfeXmlToClient {
  return (input) =>
    dependencies.unitOfWork.execute((transaction) =>
      executeSend({ dependencies, input, transaction }),
    )
}
