/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  NfeXmlDelivery,
  NfeXmlRecipientOption,
  NfeXmlRecipientRef,
  NfeXmlState,
} from './nfeXml.types'
import { NFE_XML_REASONS, type NfeXmlReason } from './nfeXml.types'

/** Forma do endereço, a mesma guarda da 279: sem espaço nem separador. A API valida de novo. */
const ADDRESS_PATTERN = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/u

export function looksLikeEmailAddress(value: string): boolean {
  return ADDRESS_PATTERN.test(value.trim())
}

/** O motivo desconhecido (API mais nova que o app) cai na frase genérica, nunca em chave solta na tela. */
export function resolveReasonKey(reason: null | string): NfeXmlReason | 'generic' {
  return NFE_XML_REASONS.find((known) => known === reason) ?? 'generic'
}

/** A referência que o POST aceita de volta: o app nunca vê o endereço em claro de quem veio do cadastro. */
export function toRecipientRef(option: NfeXmlRecipientOption): NfeXmlRecipientRef | undefined {
  if (option.contactId !== null) return { contactId: option.contactId }
  if (option.stopRecipientId !== null) return { stopRecipientId: option.stopRecipientId }
  if (option.nfeRecipient) return { nfeRecipient: true }
  return undefined
}

export function recipientKey(option: NfeXmlRecipientOption): string {
  return option.contactId ?? option.stopRecipientId ?? `nfe:${option.addressMasked}`
}

export function preselectedKeys(recipients: readonly NfeXmlRecipientOption[]): readonly string[] {
  return recipients.filter((option) => option.preselected).map(recipientKey)
}

export type NfeXmlSummary =
  | Readonly<{ kind: 'failed'; reason: null | string }>
  | Readonly<{ kind: 'none' }>
  | Readonly<{ at: string; count: number; kind: 'queued' | 'sent' }>
  | Readonly<{ kind: 'skipped'; reason: null | string }>

function isDelivered(delivery: NfeXmlDelivery): boolean {
  return delivery.status === 'sent' || delivery.status === 'queued'
}

/**
 * O que a linha da nota diz depois do envio. Enviado vence falha (um destinatário que recebeu basta para a linha dizer
 * "enviado"); a hora é a do último e-mail que saiu; sem nada entregue, a falha mais recente explica o porquê.
 */
export function summarizeDeliveries(deliveries: readonly NfeXmlDelivery[]): NfeXmlSummary {
  const delivered = deliveries.filter(isDelivered)
  if (delivered.length > 0) {
    const latest = delivered.toSorted((left, right) =>
      right.requestedAt.localeCompare(left.requestedAt),
    )[0]
    const allSent = delivered.every((delivery) => delivery.status === 'sent')
    return {
      at: latest?.sentAt ?? latest?.requestedAt ?? '',
      count: new Set(delivered.map((delivery) => delivery.addressMasked ?? delivery.deliveryId))
        .size,
      kind: allSent ? 'sent' : 'queued',
    }
  }
  const last = deliveries.toSorted((left, right) =>
    right.requestedAt.localeCompare(left.requestedAt),
  )[0]
  if (last === undefined) return { kind: 'none' }
  return last.status === 'skipped'
    ? { kind: 'skipped', reason: last.reason }
    : { kind: 'failed', reason: last.reason }
}

/** A parada fica em destaque quando o cliente precisa do XML e nada saiu ainda (ou o que saiu falhou). */
export function isStopHighlighted(states: readonly (NfeXmlState | undefined)[]): boolean {
  return states.some(
    (state) =>
      state !== undefined &&
      state.required &&
      summarizeDeliveries(state.deliveries).kind !== 'sent' &&
      summarizeDeliveries(state.deliveries).kind !== 'queued',
  )
}
