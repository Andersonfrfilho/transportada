/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { TripStopNfeXml, TripStopNfeXmlRecipient } from './tripStopNfeXml.types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function recipientFromApi(value: unknown): TripStopNfeXmlRecipient {
  if (
    !isRecord(value) ||
    typeof value.addressMasked !== 'string' ||
    typeof value.id !== 'string' ||
    !(value.contactId === null || typeof value.contactId === 'string')
  ) {
    throw new Error('RESPONSE_INVALID')
  }
  return { addressMasked: value.addressMasked, contactId: value.contactId, id: value.id }
}

function stopFromApi(value: unknown): TripStopNfeXml {
  if (
    !isRecord(value) ||
    typeof value.stopId !== 'string' ||
    typeof value.clientNeedsNfeXml !== 'boolean' ||
    typeof value.effectiveRequired !== 'boolean' ||
    !(value.required === null || typeof value.required === 'boolean') ||
    !(value.clientName === null || typeof value.clientName === 'string') ||
    !Array.isArray(value.clientRecipients) ||
    !Array.isArray(value.stopRecipients)
  ) {
    throw new Error('RESPONSE_INVALID')
  }
  return {
    clientName: value.clientName,
    clientNeedsNfeXml: value.clientNeedsNfeXml,
    clientRecipients: value.clientRecipients.map(recipientFromApi),
    effectiveRequired: value.effectiveRequired,
    required: value.required,
    stopId: value.stopId,
    stopRecipients: value.stopRecipients.map(recipientFromApi),
  }
}

export function tripStopNfeXmlListFromApi(payload: unknown): readonly TripStopNfeXml[] {
  const data = isRecord(payload) ? payload.data : undefined
  if (!Array.isArray(data)) throw new Error('RESPONSE_INVALID')
  return data.map(stopFromApi)
}

export function tripStopNfeXmlFromApi(payload: unknown): TripStopNfeXml {
  return stopFromApi(isRecord(payload) ? payload.data : undefined)
}

/** Espelha a guarda de forma da API (spec 279 D4): um endereço só, sem `\r\n,;<>` nem espaço. */
const ADDRESS_PATTERN = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/u

export function isValidNfeXmlAddress(address: string): boolean {
  const trimmed = address.trim()
  return trimmed.length > 0 && trimmed.length <= 254 && ADDRESS_PATTERN.test(trimmed)
}
