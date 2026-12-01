/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 (T1, contrato): o vocabulário do envio do XML da NF-e ao cliente de entrega. A CHECK do banco, a API, o
 * worker (anexo, T2), o app do motorista (T5), o painel (T4) e o bot (T6) leem daqui ou de uma cópia por valor presa por
 * contrato de paridade. Nenhum outro lugar lista estes valores.
 */

/** D3: quem pediu o envio. `automation` é o envio sozinho do despacho e do vínculo tardio (D12). */
export const NFE_XML_DELIVERY_REQUESTER_KINDS = ['driver', 'office', 'automation'] as const
export type NfeXmlDeliveryRequesterKind = (typeof NFE_XML_DELIVERY_REQUESTER_KINDS)[number]

/** D3: por onde o pedido chegou. O motorista pede pelo app ou pelo bot; o escritório, pelo painel; o sistema, sozinho. */
export const NFE_XML_DELIVERY_CHANNELS = ['app', 'whatsapp', 'panel', 'auto'] as const
export type NfeXmlDeliveryChannel = (typeof NFE_XML_DELIVERY_CHANNELS)[number]

/** O canal de cada quem: a CHECK do banco amarra os dois, e a política do domínio lê a mesma tabela. */
export const NFE_XML_DELIVERY_CHANNELS_BY_REQUESTER: Readonly<
  Record<NfeXmlDeliveryRequesterKind, readonly NfeXmlDeliveryChannel[]>
> = {
  automation: ['auto'],
  driver: ['app', 'whatsapp'],
  office: ['panel'],
}

/**
 * D5: de onde saiu o destinatário — e-mails da parada (override da rota), do cadastro do cliente (`nfe_xml`), o
 * `<dest><email>` da própria nota, ou o informado na hora por quem pediu.
 */
export const NFE_XML_DELIVERY_ADDRESS_SOURCES = ['stop', 'client', 'nfe', 'informed'] as const
export type NfeXmlDeliveryAddressSource = (typeof NFE_XML_DELIVERY_ADDRESS_SOURCES)[number]

/**
 * D8: o estado de **um destinatário** de um pedido (um e-mail por endereço, decisão 4 do evidence da T0). `queued` é
 * a mensagem na fila do e-mail transacional; o worker fecha em `sent` ou `failed`. `skipped` é o "não enviado" com
 * motivo: nada foi para a fila.
 */
export const NFE_XML_DELIVERY_STATUSES = ['queued', 'sent', 'failed', 'skipped'] as const
export type NfeXmlDeliveryStatus = (typeof NFE_XML_DELIVERY_STATUSES)[number]

/** Os estados que já levaram (ou estão levando) o XML: repetir o pedido devolve "já enviado" (D7). */
export const NFE_XML_DELIVERY_DELIVERED_STATUSES = [
  'queued',
  'sent',
] as const satisfies readonly NfeXmlDeliveryStatus[]

/**
 * O motivo do `failed` e do `skipped`. Lista fechada: cada canal tem a própria frase para cada motivo (contrato de
 * paridade nas etapas do app, do painel e do bot).
 *
 * - `no_recipient`: o envio automático (D12) não achou e-mail nenhum (parada, cadastro e nota).
 * - `xml_unavailable`: o objeto do XML não está no storage, ou o hash não bate com `nfe_documents.xml_sha256`.
 * - `attachment_too_large`: o XML passa do limite de anexo do e-mail.
 * - `mail_not_ready`: o domínio de envio da transportadora não está verificado (`resolveMailSendReadiness`).
 * - `recipient_not_allowed`: fora da lista `EMAIL_ALLOWED_RECIPIENTS` (staging).
 * - `document_not_authorized`: nota cancelada ou denegada — o automático pula em vez de mandar calado.
 * - `send_failed`: o provedor recusou ou caiu.
 * - `bounced`: o e-mail voltou depois de aceito.
 */
export const NFE_XML_DELIVERY_REASONS = [
  'no_recipient',
  'xml_unavailable',
  'attachment_too_large',
  'mail_not_ready',
  'recipient_not_allowed',
  'document_not_authorized',
  'send_failed',
  'bounced',
] as const
export type NfeXmlDeliveryReason = (typeof NFE_XML_DELIVERY_REASONS)[number]

/**
 * D6/D7: o que a API responde a quem pediu, por destinatário. É o **código**, nunca a frase: o app, o painel e o bot
 * têm cada um a sua frase para cada código (proposta 7 do evidence da T0).
 *
 * - `queued`: o XML entrou na fila agora.
 * - `already_sent`: o mesmo endereço já recebeu (ou está recebendo) o XML desta nota e o pedido não disse "enviar de
 *   novo" — nada novo sai.
 * - `skipped`: não foi para a fila; o motivo vem junto.
 */
export const NFE_XML_DELIVERY_OUTCOMES = ['queued', 'already_sent', 'skipped'] as const
export type NfeXmlDeliveryOutcome = (typeof NFE_XML_DELIVERY_OUTCOMES)[number]

/** D5: sem lista aberta. */
export const NFE_XML_DELIVERY_MAX_RECIPIENTS = 5
/** D7: no máximo 3 pedidos que mandam alguma coisa, por nota, no dia de Brasília. */
export const NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY = 3
/** O mesmo teto da chave de idempotência do resto da API (`parseIdempotencyKey`). */
export const NFE_XML_DELIVERY_KEY_MAX_LENGTH = 200
/** Mesmo limite de `delivery_client_contacts.address` e de `nfe_documents.recipient_email`. */
export const NFE_XML_DELIVERY_ADDRESS_MAX_LENGTH = 254

/** Spec 349 T1: o fio de e-mail do envio do XML. Uma conversa por envio, sem contratante (a resposta não cai em lugar nenhum). */
export const NFE_XML_DELIVERY_MAIL_SUBJECT_TYPE = 'nfe_xml_delivery'
