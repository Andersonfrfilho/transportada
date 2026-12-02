/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1: as recusas do pedido de envio do XML. Cada canal (app, painel, bot) tem a própria frase para cada código.
 */
import { ApiError } from '../../shared/api.error.js'

/**
 * A nota não existe, não é desta empresa, não está nesta viagem ou — para o motorista — não está na viagem atual dele.
 * Uma resposta só para os quatro casos (BOLA, OWASP API1): o motorista nunca sabe se a nota de outra viagem existe.
 */
export class NfeXmlDocumentNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'NFE_XML_DOCUMENT_NOT_FOUND',
      message: 'The document was not found in this trip',
      status: 404,
    })
  }
}

/** CA07 / D4: nota cancelada ou denegada na SEFAZ não tem XML ao cliente. */
export class NfeXmlDocumentNotAuthorizedError extends ApiError {
  public constructor(status: string) {
    super({
      code: 'NFE_XML_DOCUMENT_NOT_AUTHORIZED',
      details: [{ field: 'documentStatus', message: status }],
      message: 'Cancelled or denied documents cannot be sent to the client',
      status: 409,
    })
  }
}

/** D7: no máximo 3 pedidos que mandam alguma coisa, por nota, no dia de Brasília. */
export class NfeXmlDailyLimitReachedError extends ApiError {
  public constructor() {
    super({
      code: 'NFE_XML_DAILY_LIMIT_REACHED',
      message: 'This document reached the daily limit of XML deliveries',
      status: 429,
    })
  }
}

/**
 * D5: o destinatário escolhido não existe para esta nota — o `contactId` não é e-mail do cliente da nota (outro cliente,
 * WhatsApp, apagado ou de outra empresa), o `stopRecipientId` não é da parada da nota, ou a nota não tem e-mail do
 * destinatário (`nfeRecipient`).
 */
export class NfeXmlRecipientNotFoundError extends ApiError {
  public constructor(
    index: number,
    field: 'contactId' | 'nfeRecipient' | 'stopRecipientId' = 'contactId',
  ) {
    super({
      code: 'NFE_XML_RECIPIENT_NOT_FOUND',
      details: [{ field: `recipients.${index}.${field}`, message: 'not_found' }],
      message: 'The chosen e-mail does not belong to this client',
      status: 422,
    })
  }
}

/** A mesma chave do pedido (o toque) com outro pedido: outra nota, outros destinatários ou outro "enviar de novo". */
export class NfeXmlIdempotencyKeyReusedError extends ApiError {
  public constructor() {
    super({
      code: 'NFE_XML_IDEMPOTENCY_KEY_REUSED',
      message: 'The idempotency key was already used for a different request',
      status: 409,
    })
  }
}

/** D5 + 279 D2: "guardar para este cliente" com os 10 e-mails do tipo já usados. Nada é enviado. */
export class NfeXmlClientEmailLimitReachedError extends ApiError {
  public constructor() {
    super({
      code: 'NFE_XML_CLIENT_EMAIL_LIMIT_REACHED',
      message: 'The client already has the maximum number of XML e-mails',
      status: 409,
    })
  }
}

/** "Guardar para este cliente" numa nota cujo destinatário não está no cadastro de clientes de entrega. */
export class NfeXmlClientNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'NFE_XML_CLIENT_NOT_FOUND',
      message: 'The document recipient is not a registered delivery client',
      status: 422,
    })
  }
}
