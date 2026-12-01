/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1 (RF3): o corpo estrito do pedido de envio do XML — o mesmo para o motorista e para o painel.
 *
 * ```json
 * {
 *   "idempotencyKey": "<16 a 200 caracteres [A-Za-z0-9._:-]>",
 *   "recipients": [
 *     { "contactId": "<uuid>" },
 *     { "stopRecipientId": "<uuid>" },
 *     { "nfeRecipient": true },
 *     { "address": "compras@cliente.com.br", "saveToClient": true }
 *   ],
 *   "resend": false
 * }
 * ```
 *
 * De 1 a 5 destinatários (D5), sem repetir contato nem endereço (caixa ignorada). Chave desconhecida é 400. O endereço
 * em claro só existe neste corpo e no banco; toda resposta leva a forma mascarada.
 */
import { z } from 'zod'

import { parseIdempotencyKey } from '../../cte-batches/presentation/cte-batch.schema.js'
import { invalidRequest, parseBody } from '../../http/request-parsing.service.js'
import { DELIVERY_CLIENT_EMAIL_ADDRESS_MAX_LENGTH } from '../../shared/delivery-client-email.constant.js'
import {
  NFE_XML_DELIVERY_KEY_MAX_LENGTH,
  NFE_XML_DELIVERY_MAX_RECIPIENTS,
} from '../../shared/nfe-xml-delivery.constant.js'
import type { NfeXmlRecipientRequest } from '../application/nfe-xml-delivery.port.js'
import { normalizeNfeXmlAddressKey } from '../domain/nfe-xml-delivery.policy.js'

/**
 * Spec 279 D4: forma do endereço, sem `\r\n,;<>` nem espaço — o que separa destinatário ou injeta cabeçalho. Guarda de
 * forma, não prova de que a caixa existe (a mesma de `delivery-client-email.schema.ts`).
 */
const ADDRESS_PATTERN = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/u

const contactRecipientSchema = z.object({ contactId: z.string().uuid() }).strict()
/** T2: o e-mail do override da parada e o da própria nota voltam pela referência que a leitura do estado deu. */
const stopRecipientSchema = z.object({ stopRecipientId: z.string().uuid() }).strict()
const nfeRecipientSchema = z.object({ nfeRecipient: z.literal(true) }).strict()
const addressRecipientSchema = z
  .object({
    address: z.string().trim().max(DELIVERY_CLIENT_EMAIL_ADDRESS_MAX_LENGTH).regex(ADDRESS_PATTERN),
    saveToClient: z.boolean().optional(),
  })
  .strict()

const BODY_SCHEMA = z
  .object({
    idempotencyKey: z.string().max(NFE_XML_DELIVERY_KEY_MAX_LENGTH),
    recipients: z
      .array(
        z.union([
          contactRecipientSchema,
          stopRecipientSchema,
          nfeRecipientSchema,
          addressRecipientSchema,
        ]),
      )
      .min(1)
      .max(NFE_XML_DELIVERY_MAX_RECIPIENTS),
    resend: z.boolean().optional(),
  })
  .strict()
  .readonly()

export type NfeXmlDeliveryRequestBody = Readonly<{
  idempotencyKey: string
  recipients: readonly NfeXmlRecipientRequest[]
  resend: boolean
}>

function toRecipient(
  recipient:
    | z.infer<typeof addressRecipientSchema>
    | z.infer<typeof contactRecipientSchema>
    | z.infer<typeof nfeRecipientSchema>
    | z.infer<typeof stopRecipientSchema>,
): NfeXmlRecipientRequest {
  if ('contactId' in recipient) return { contactId: recipient.contactId, kind: 'contact' }
  if ('stopRecipientId' in recipient) {
    return { kind: 'stop_recipient', stopRecipientId: recipient.stopRecipientId }
  }
  if ('nfeRecipient' in recipient) return { kind: 'nfe_recipient' }
  return {
    address: recipient.address,
    kind: 'address',
    saveToClient: recipient.saveToClient ?? false,
  }
}

/** Repetir o mesmo destinatário no mesmo pedido é erro de quem montou o pedido, não "já enviado". */
function assertNoRepeatedRecipient(recipients: readonly NfeXmlRecipientRequest[]): void {
  const seen = new Set<string>()
  recipients.forEach((recipient, index) => {
    const key =
      recipient.kind === 'contact'
        ? `contact:${recipient.contactId}`
        : recipient.kind === 'stop_recipient'
          ? `stop:${recipient.stopRecipientId}`
          : recipient.kind === 'nfe_recipient'
            ? 'nfe'
            : `address:${normalizeNfeXmlAddressKey(recipient.address)}`
    if (seen.has(key)) {
      throw invalidRequest([{ field: `recipients.${index}`, message: 'Repeated recipient' }])
    }
    seen.add(key)
  })
}

export async function parseNfeXmlDeliveryRequest(
  request: Request,
): Promise<NfeXmlDeliveryRequestBody> {
  const body = await parseBody(BODY_SCHEMA, request)
  const recipients = body.recipients.map(toRecipient)
  assertNoRepeatedRecipient(recipients)
  return {
    idempotencyKey: parseIdempotencyKey(body.idempotencyKey),
    recipients,
    resend: body.resend ?? false,
  }
}
