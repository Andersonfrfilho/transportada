/* Copyright (c) 2026 Ada Technology. MIT License. */

/** ⚠️ Cópia por valor do que a API devolve em `GET /trips/:id/nfe-xml-stops` (spec 349 T4). */
export type TripStopNfeXmlRecipient = Readonly<{
  addressMasked: string
  /** Contato do cadastro do cliente; `null` é o e-mail digitado na rota. */
  contactId: string | null
  id: string
}>

export type TripStopNfeXml = Readonly<{
  clientName: string | null
  clientNeedsNfeXml: boolean
  clientRecipients: readonly TripStopNfeXmlRecipient[]
  /** O que vale para a parada: o override, senão o cadastro. */
  effectiveRequired: boolean
  /** Override da rota; `null` segue o cadastro. */
  required: boolean | null
  stopId: string
  /** E-mails do override; vazio, valem os do cadastro. */
  stopRecipients: readonly TripStopNfeXmlRecipient[]
}>

export type TripStopNfeXmlWrite = Readonly<{
  addresses: readonly string[]
  contactIds: readonly string[]
  keepRecipientIds: readonly string[]
  required: boolean | null
  saveToClient: boolean
}>

export const TRIP_STOP_NFE_XML_MAX_RECIPIENTS = 5
