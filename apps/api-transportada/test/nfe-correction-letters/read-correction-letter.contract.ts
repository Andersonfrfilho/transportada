/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import type { CorrectionLetterSourcePort } from '../../src/nfe-correction-letters/application/read-correction-letter.port.js'
import { createReadCorrectionLetterUseCase } from '../../src/nfe-correction-letters/application/read-correction-letter.use-case.js'
import { NfeCorrectionLetterNotFoundError } from '../../src/nfe-correction-letters/domain/nfe-correction-letter.error.js'
import type { CorrectionLetterSource } from '../../src/nfe-correction-letters/domain/nfe-correction-letter.types.js'
import {
  buildSyntheticCorrectionLetterXml,
  SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY,
} from '../fixtures/correction-letter-xml.fixture.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000002'
const NFE_DOCUMENT_ID = '00000000-0000-4000-8000-0000000000a1'
const TRIP_DOCUMENT_ID = '00000000-0000-4000-8000-0000000000b1'
const DRIVER_ID = '00000000-0000-4000-8000-0000000000d1'

const SOURCE: CorrectionLetterSource = {
  accessKey: SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY,
  bucket: 'bucket',
  objectKey: 'cce/2.xml',
  summary: {
    correctionText: 'texto',
    eventId: '00000000-0000-4000-8000-0000000000e2',
    occurredAt: '2026-12-01T13:30:00.000Z',
    protocol: '135260000000777',
    registeredAt: '2026-12-01T13:31:07.000Z',
    sequence: 2,
  },
}

type Harness = {
  readonly asked: string[]
  readonly logs: Record<string, unknown>[]
  readonly useCase: ReturnType<typeof createReadCorrectionLetterUseCase>
}

function build(input: {
  readonly reachable?: boolean
  readonly source?: CorrectionLetterSource | null
  readonly xml?: Uint8Array | Error
}): Harness {
  const asked: string[] = []
  const logs: Record<string, unknown>[] = []
  const source = input.source === undefined ? SOURCE : input.source
  const port: CorrectionLetterSourcePort = {
    findCurrentForNfeDocument: async (query) => {
      asked.push(`nfe:${query.documentId}`)
      return source
    },
    findCurrentForTripDocument: async (query) => {
      asked.push(`trip:${query.documentId}`)
      return source
    },
  }
  const useCase = createReadCorrectionLetterUseCase({
    logger: {
      error: () => undefined,
      info: () => undefined,
      warn: (_message: string, metadata?: Record<string, unknown>) => {
        logs.push(metadata ?? {})
      },
    },
    reachable: {
      findReachableDocument: async () => (input.reachable === false ? null : { tripId: 'trip' }),
    },
    renderer: { render: async () => ({ bytes: new TextEncoder().encode('%PDF-fake') }) },
    source: port,
    xmlReader: {
      readXml: async () => {
        if (input.xml instanceof Error) throw input.xml
        return input.xml ?? new TextEncoder().encode(buildSyntheticCorrectionLetterXml())
      },
    },
  })
  return { asked, logs, useCase }
}

describe('read correction letter', () => {
  /** CA02: o XML entregue é o que está guardado, byte a byte — inclusive o que um parser normalizaria. */
  test('delivers the stored XML bytes untouched', async () => {
    const stored = new TextEncoder().encode(
      '<?xml version="1.0"?>\r\n<procEventoNFe>  </procEventoNFe>\r\n',
    )
    const { useCase } = build({ xml: stored })

    const file = await useCase.readXml({ companyId: COMPANY_ID, documentId: NFE_DOCUMENT_ID })

    expect(Buffer.from(file.bytes).equals(Buffer.from(stored))).toBe(true)
    expect(file.fileName).toBe(`cce-${SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY}-2.xml`)
  })

  test('summarises the current letter', async () => {
    const { useCase } = build({})

    expect(
      await useCase.readSummary({ companyId: COMPANY_ID, documentId: NFE_DOCUMENT_ID }),
    ).toEqual(SOURCE.summary)
  })

  test('renders the PDF from the stored XML', async () => {
    const { useCase } = build({})

    const file = await useCase.readPdf({ companyId: COMPANY_ID, documentId: NFE_DOCUMENT_ID })

    expect(new TextDecoder().decode(file.bytes)).toBe('%PDF-fake')
    expect(file.fileName).toBe(`cce-${SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY}-2.pdf`)
  })

  test('the office reads by the NF-e, the driver by the trip document', async () => {
    const office = build({})
    const driver = build({})

    await office.useCase.readSummary({ companyId: COMPANY_ID, documentId: NFE_DOCUMENT_ID })
    await driver.useCase.readSummary({
      companyId: COMPANY_ID,
      documentId: TRIP_DOCUMENT_ID,
      driverId: DRIVER_ID,
    })

    expect(office.asked).toEqual([`nfe:${NFE_DOCUMENT_ID}`])
    expect(driver.asked).toEqual([`trip:${TRIP_DOCUMENT_ID}`])
  })

  /** CA04: nota de outra viagem responde igual a nota sem carta — o 404 não revela que ela existe. */
  test('answers 404 to a note outside the driver trips, without looking up the letter', async () => {
    const { asked, useCase } = build({ reachable: false })
    const query = { companyId: COMPANY_ID, documentId: TRIP_DOCUMENT_ID, driverId: DRIVER_ID }

    for (const read of [useCase.readSummary, useCase.readXml, useCase.readPdf]) {
      const failure = await read(query).catch((caught: unknown) => caught)
      expect(failure).toBeInstanceOf(NfeCorrectionLetterNotFoundError)
      expect(failure).toMatchObject({ code: 'NFE_CORRECTION_LETTER_NOT_FOUND', status: 404 })
    }
    expect(asked).toEqual([])
  })

  test('answers 404 when the note has no letter', async () => {
    const { useCase } = build({ source: null })

    const failure = await useCase
      .readSummary({ companyId: COMPANY_ID, documentId: NFE_DOCUMENT_ID })
      .catch((caught: unknown) => caught)

    expect(failure).toMatchObject({ code: 'NFE_CORRECTION_LETTER_NOT_FOUND', status: 404 })
  })

  /** CA06: objeto sumido ou ilegível é 404 com código, nunca arquivo vazio; o log leva só ids. */
  test('answers 404 with the code when the object is gone, and logs ids only', async () => {
    const { logs, useCase } = build({ xml: new Error('NoSuchKey') })
    const query = { companyId: COMPANY_ID, documentId: NFE_DOCUMENT_ID }

    for (const read of [useCase.readXml, useCase.readPdf]) {
      const failure = await read(query).catch((caught: unknown) => caught)
      expect(failure).toMatchObject({ code: 'NFE_CORRECTION_LETTER_NOT_FOUND', status: 404 })
    }
    expect(logs).toHaveLength(2)
    expect(logs[0]).toEqual({
      companyId: COMPANY_ID,
      documentId: NFE_DOCUMENT_ID,
      errorName: 'Error',
      eventId: SOURCE.summary.eventId,
    })
  })

  test('answers 404 instead of an empty file when the stored object is empty', async () => {
    const { useCase } = build({ xml: new Uint8Array() })

    const failure = await useCase
      .readXml({ companyId: COMPANY_ID, documentId: NFE_DOCUMENT_ID })
      .catch((caught: unknown) => caught)

    expect(failure).toMatchObject({ code: 'NFE_CORRECTION_LETTER_NOT_FOUND', status: 404 })
  })

  test('answers 404 when the stored XML cannot be rendered', async () => {
    const failing = createReadCorrectionLetterUseCase({
      reachable: { findReachableDocument: async () => ({ tripId: 'trip' }) },
      renderer: {
        render: async () => {
          throw new Error('invalid xml')
        },
      },
      source: {
        findCurrentForNfeDocument: async () => SOURCE,
        findCurrentForTripDocument: async () => SOURCE,
      },
      xmlReader: { readXml: async () => new TextEncoder().encode('<x/>') },
    })

    const failure = await failing
      .readPdf({ companyId: COMPANY_ID, documentId: NFE_DOCUMENT_ID })
      .catch((caught: unknown) => caught)

    expect(failure).toMatchObject({ code: 'NFE_CORRECTION_LETTER_NOT_FOUND', status: 404 })
  })
})
