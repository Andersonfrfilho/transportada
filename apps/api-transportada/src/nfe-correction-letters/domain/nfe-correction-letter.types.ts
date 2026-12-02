/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */

/** O que a listagem de NF-e e o retrato da viagem dizem sobre a carta vigente da nota. */
export type CorrectionLetterBadge = Readonly<{
  occurredAt: string
  sequence: number
}>

export type CorrectionLetterSummary = Readonly<{
  correctionText: string | null
  eventId: string
  occurredAt: string
  protocol: string | null
  registeredAt: string
  sequence: number
}>

/** A carta vigente (D1) e onde o XML dela está guardado. */
export type CorrectionLetterSource = Readonly<{
  accessKey: string
  bucket: string
  objectKey: string
  summary: CorrectionLetterSummary
}>
