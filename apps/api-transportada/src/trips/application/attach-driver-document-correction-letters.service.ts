/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 350 D4: marks, on each note of the driver's trips, the current correction letter (or `null`).
 * Called by the use case after the link cut, never by the repository. One query for every note. A
 * failure only takes the field out: the driver's read is the critical path and must not fall for a
 * refinement (the app shows no icon).
 */
import { safeLogWarn } from '../../logging/safe-logger.service.js'
import type { DriverCorrectionLettersDependency } from './driver-document-correction-letter.port.js'
import type { DriverTrip, DriverTripDocument } from './find-current-driver-trip.use-case.js'

const DRIVER_CORRECTION_LETTER_UNAVAILABLE_MESSAGE = 'driver_correction_letter_unavailable'

export type AttachDriverDocumentCorrectionLettersParams = {
  readonly companyId: string
  readonly dependency?: DriverCorrectionLettersDependency
  readonly trips: readonly DriverTrip[]
}

function listAccessKeys(trips: readonly DriverTrip[]): readonly string[] {
  return [
    ...new Set(
      trips.flatMap((trip) =>
        trip.stops.flatMap((stop) => stop.documents.map((document) => document.accessKey)),
      ),
    ),
  ]
}

/** The driver's trips with `correctionLetter` on every note; the others as they came when the read fails. */
export async function attachDriverDocumentCorrectionLetters(
  params: AttachDriverDocumentCorrectionLettersParams,
): Promise<readonly DriverTrip[]> {
  const { companyId, dependency, trips } = params
  if (dependency === undefined) return trips
  const accessKeys = listAccessKeys(trips)
  if (accessKeys.length === 0) return trips

  try {
    const badges = await dependency.reader.listByAccessKey({ accessKeys, companyId })
    return trips.map((trip) => ({
      ...trip,
      stops: trip.stops.map((stop) => ({
        ...stop,
        documents: stop.documents.map(
          (document): DriverTripDocument => ({
            ...document,
            correctionLetter: badges.get(document.accessKey) ?? null,
          }),
        ),
      })),
    }))
  } catch {
    if (dependency.logger !== undefined) {
      safeLogWarn({
        logger: dependency.logger,
        message: DRIVER_CORRECTION_LETTER_UNAVAILABLE_MESSAGE,
        metadata: { accessKeyCount: accessKeys.length, companyId },
      })
    }
    return trips
  }
}
