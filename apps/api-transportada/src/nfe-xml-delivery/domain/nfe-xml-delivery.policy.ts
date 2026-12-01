/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1 (D4, D7): as regras puras do envio do XML ao cliente, que o caso de uso da T2 (`SendNfeXmlToClient`) e as
 * três portas (app, painel, bot) seguem. Sem I/O: quem lê a nota, as tentativas e a contagem do dia é o caso de uso.
 *
 * - **Quem pode (D4, CA07):** qualquer status da viagem e da nota, menos nota cancelada ou denegada. O motorista só
 *   alcança nota viva da viagem atual dele; o resto responde como inexistente.
 * - **Idempotência (D7, CA06):** a chave é por (nota, endereço). Repetir o pedido ao mesmo endereço devolve "já
 *   enviado" e não duplica; depois de falha, a nova tentativa é `:retry:N`; "enviar de novo" explícito é `:resend:N`.
 * - **Limite (D7):** no máximo 3 pedidos que mandam alguma coisa, por nota, no dia de Brasília.
 */
import { createHash } from 'node:crypto'

import type { NfeDocumentStatus } from '../../database/nfe.schema.js'
import {
  NFE_XML_DELIVERY_CHANNELS_BY_REQUESTER,
  NFE_XML_DELIVERY_DELIVERED_STATUSES,
  NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY,
  type NfeXmlDeliveryChannel,
  type NfeXmlDeliveryRequesterKind,
  type NfeXmlDeliveryStatus,
} from '../../shared/nfe-xml-delivery.constant.js'
import {
  NfeXmlDailyLimitReachedError,
  NfeXmlDocumentNotAuthorizedError,
  NfeXmlDocumentNotFoundError,
} from './nfe-xml-delivery.error.js'

/** D4/CA07: as únicas notas que não saem. `unsigned` e `authorized` saem; a nota é a que está guardada. */
export const NFE_XML_BLOCKED_DOCUMENT_STATUSES = [
  'cancelled',
  'denied',
] as const satisfies readonly NfeDocumentStatus[]

export function isNfeXmlDocumentSendable(status: NfeDocumentStatus): boolean {
  return !(NFE_XML_BLOCKED_DOCUMENT_STATUSES as readonly string[]).includes(status)
}

export function assertNfeXmlDocumentSendable(status: NfeDocumentStatus): void {
  if (!isNfeXmlDocumentSendable(status)) throw new NfeXmlDocumentNotAuthorizedError(status)
}

/**
 * CA07: a nota que o motorista pede tem de ser um vínculo **vivo** (`released_at` nulo) da viagem atual dele. A viagem
 * atual é a do vínculo da conta (`/me/trips/current`), nunca um id do corpo; o status dela não trava nada (D4).
 */
export function assertDriverReachesDocument(input: {
  readonly currentTripId: null | string
  readonly document: null | { readonly releasedAt: Date | null; readonly tripId: string }
}): void {
  const { currentTripId, document } = input
  if (currentTripId === null || document === null) throw new NfeXmlDocumentNotFoundError()
  if (document.tripId !== currentTripId || document.releasedAt !== null) {
    throw new NfeXmlDocumentNotFoundError()
  }
}

/** O canal de cada quem: a mesma tabela da CHECK `nfe_xml_deliveries_requester_channel_check`. */
export function isNfeXmlChannelAllowed(
  requesterKind: NfeXmlDeliveryRequesterKind,
  channel: NfeXmlDeliveryChannel,
): boolean {
  return NFE_XML_DELIVERY_CHANNELS_BY_REQUESTER[requesterKind].includes(channel)
}

/** O endereço como chave: sem espaço nas pontas e sem caixa (`Compras@` e `compras@` são o mesmo destinatário). */
export function normalizeNfeXmlAddressKey(address: string): string {
  return address.trim().toLowerCase()
}

/**
 * D7: a chave base de um destinatário. **Não** leva a parada: a reconciliação recria a parada com outro id, e a mesma
 * nota ao mesmo endereço sairia duas vezes. O endereço entra só como hash (a chave aparece em log e em evento).
 */
export function deriveNfeXmlDeliveryBaseKey(input: {
  readonly address: string
  readonly nfeDocumentId: string
}): string {
  const addressHash = createHash('sha256')
    .update(normalizeNfeXmlAddressKey(input.address))
    .digest('hex')
  return `nfe-xml:${input.nfeDocumentId}:${addressHash}`
}

export type NfeXmlDeliveryAttempt = Readonly<{
  attempt: number
  deliveryKey: string
  id: string
  status: NfeXmlDeliveryStatus
}>

export type NfeXmlRecipientPlan =
  | Readonly<{ attempt: number; deliveryKey: string; kind: 'send' }>
  | Readonly<{ kind: 'already_sent'; previous: NfeXmlDeliveryAttempt }>

/**
 * D7/CA06: o que fazer com um destinatário, dadas as tentativas já gravadas **da mesma chave base** (qualquer ordem).
 *
 * - nenhuma tentativa → envia com a chave base (tentativa 0);
 * - a última saiu ou está saindo (`queued`/`sent`) → "já enviado", a não ser com `resend` ("enviar de novo");
 * - a última falhou ou foi pulada → envia de novo (`:retry:N`), sem precisar de `resend`.
 */
export function planNfeXmlRecipient(input: {
  readonly attempts: readonly NfeXmlDeliveryAttempt[]
  readonly baseKey: string
  readonly resend: boolean
}): NfeXmlRecipientPlan {
  const { attempts, baseKey, resend } = input
  const latest = attempts.reduce<NfeXmlDeliveryAttempt | undefined>(
    (current, attempt) =>
      current === undefined || attempt.attempt > current.attempt ? attempt : current,
    undefined,
  )
  if (latest === undefined) return { attempt: 0, deliveryKey: baseKey, kind: 'send' }

  const next = latest.attempt + 1
  const delivered = (NFE_XML_DELIVERY_DELIVERED_STATUSES as readonly string[]).includes(
    latest.status,
  )
  if (!delivered) return { attempt: next, deliveryKey: `${baseKey}:retry:${next}`, kind: 'send' }
  if (!resend) return { kind: 'already_sent', previous: latest }
  return { attempt: next, deliveryKey: `${baseKey}:resend:${next}`, kind: 'send' }
}

/**
 * D7: o teto vale só para o pedido que **manda** alguma coisa. Um pedido que só devolve "já enviado" nunca é recusado
 * pelo limite (é a resposta idempotente do segundo toque). `requestsToday` conta os pedidos do dia de Brasília desta
 * nota que puseram alguma linha na fila (`queued`/`sent`/`failed`), automação incluída.
 */
export function assertNfeXmlDailyLimit(input: {
  readonly requestsToday: number
  readonly sendsSomething: boolean
}): void {
  if (!input.sendsSomething) return
  if (input.requestsToday >= NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY) {
    throw new NfeXmlDailyLimitReachedError()
  }
}
