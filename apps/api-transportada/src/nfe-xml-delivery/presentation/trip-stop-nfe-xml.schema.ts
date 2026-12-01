/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T4 (D2): corpo estrito do PUT do XML da parada. `required: null` volta a seguir o cadastro do cliente;
 * até 5 e-mails no total (contatos do cadastro por `contactIds`, digitados por `addresses`), sem repetir.
 */
import { z } from 'zod'

import { parseBody } from '../../http/request-parsing.service.js'
import { DELIVERY_CLIENT_EMAIL_ADDRESS_MAX_LENGTH } from '../../shared/delivery-client-email.constant.js'
import { NFE_XML_DELIVERY_MAX_RECIPIENTS } from '../../shared/nfe-xml-delivery.constant.js'
import type { TripStopNfeXmlWrite } from '../application/trip-stop-nfe-xml.port.js'

/** Mesma guarda de forma da 279 D4: sem `\r\n,;<>` nem espaço. */
const ADDRESS_PATTERN = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/u

const bodySchema = z
  .object({
    addresses: z
      .array(z.string().trim().max(DELIVERY_CLIENT_EMAIL_ADDRESS_MAX_LENGTH).regex(ADDRESS_PATTERN))
      .max(NFE_XML_DELIVERY_MAX_RECIPIENTS)
      .default([]),
    contactIds: z.array(z.string().uuid()).max(NFE_XML_DELIVERY_MAX_RECIPIENTS).default([]),
    keepRecipientIds: z.array(z.string().uuid()).max(NFE_XML_DELIVERY_MAX_RECIPIENTS).default([]),
    required: z.boolean().nullable(),
    saveToClient: z.boolean().default(false),
  })
  .strict()
  .refine(
    (body) =>
      body.addresses.length + body.contactIds.length + body.keepRecipientIds.length <=
      NFE_XML_DELIVERY_MAX_RECIPIENTS,
    { message: 'At most 5 recipients', path: ['addresses'] },
  )
  .refine(
    (body) =>
      new Set(body.addresses.map((address) => address.toLowerCase())).size ===
        body.addresses.length &&
      new Set(body.contactIds).size === body.contactIds.length &&
      new Set(body.keepRecipientIds).size === body.keepRecipientIds.length,
    { message: 'Recipients must not repeat', path: ['addresses'] },
  )

export async function parseTripStopNfeXmlRequest(request: Request): Promise<TripStopNfeXmlWrite> {
  return parseBody(bodySchema, request)
}
