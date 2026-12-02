/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { attachDriverDocumentCorrectionLetters } from '../../src/trips/application/attach-driver-document-correction-letters.service.js'
import type { DriverCorrectionLettersDependency } from '../../src/trips/application/driver-document-correction-letter.port.js'
import type { DriverTrip } from '../../src/trips/application/find-current-driver-trip.use-case.js'

const WITH_LETTER = '35260712345678000199550010000000011000000013'
const WITHOUT_LETTER = '35260712345678000199550010000000021000000010'

function buildTrips(): readonly DriverTrip[] {
  const document = (accessKey: string) => ({ accessKey, id: `document-${accessKey}` })
  return [
    { id: 'trip', stops: [{ documents: [document(WITH_LETTER), document(WITHOUT_LETTER)] }] },
  ] as unknown as readonly DriverTrip[]
}

function documentsOf(trips: readonly DriverTrip[]) {
  return trips.flatMap((trip) => trip.stops.flatMap((stop) => stop.documents))
}

describe('attachDriverDocumentCorrectionLetters', () => {
  test('marks the notes that have a letter and gives null to the others, in one query', async () => {
    const asked: (readonly string[])[] = []
    const dependency: DriverCorrectionLettersDependency = {
      reader: {
        listByAccessKey: async (input) => {
          asked.push(input.accessKeys)
          return new Map([[WITH_LETTER, { occurredAt: '2026-12-01T13:30:00.000Z', sequence: 2 }]])
        },
      },
    }

    const trips = await attachDriverDocumentCorrectionLetters({
      companyId: 'company',
      dependency,
      trips: buildTrips(),
    })

    expect(documentsOf(trips).map((document) => document.correctionLetter)).toEqual([
      { occurredAt: '2026-12-01T13:30:00.000Z', sequence: 2 },
      null,
    ])
    expect(asked).toEqual([[WITH_LETTER, WITHOUT_LETTER]])
  })

  test('leaves the trips as they came when no dependency is given', async () => {
    const trips = buildTrips()

    expect(await attachDriverDocumentCorrectionLetters({ companyId: 'company', trips })).toBe(trips)
  })

  /** A leitura do motorista é o caminho crítico: o ícone é refinamento e some sozinho. */
  test('a failing read only takes the field out, and logs counts only', async () => {
    const warnings: Record<string, unknown>[] = []
    const trips = buildTrips()

    const result = await attachDriverDocumentCorrectionLetters({
      companyId: 'company',
      dependency: {
        logger: {
          error: () => undefined,
          info: () => undefined,
          warn: (_message: string, metadata?: Record<string, unknown>) => {
            warnings.push(metadata ?? {})
          },
        },
        reader: {
          listByAccessKey: async () => {
            throw new Error('database down')
          },
        },
      },
      trips,
    })

    expect(result).toBe(trips)
    expect(warnings).toEqual([{ accessKeyCount: 2, companyId: 'company' }])
  })
})
