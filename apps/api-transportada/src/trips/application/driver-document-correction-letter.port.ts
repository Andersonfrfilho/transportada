/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 350 D4: what the driver's current-trip read asks to show the correction-letter icon on a note.
 * Only the sequence and the event date: the text and the XML come from the document routes, which
 * re-check that the note is on the driver's own trip.
 */
import type { ApiLogger } from '../../shared/api.types.js'
import type { CorrectionLetterBadge } from '../../nfe-correction-letters/domain/nfe-correction-letter.types.js'

export type DriverDocumentCorrectionLetterPort = {
  listByAccessKey(input: {
    readonly accessKeys: readonly string[]
    readonly companyId: string
  }): Promise<ReadonlyMap<string, CorrectionLetterBadge>>
}

export type DriverCorrectionLettersDependency = {
  /** Without a logger the failure is silent; with it, it leaves a trace of counts only. */
  readonly logger?: ApiLogger
  readonly reader: DriverDocumentCorrectionLetterPort
}
