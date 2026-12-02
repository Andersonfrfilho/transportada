/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'

import { nfeDocuments, nfeEvents } from '../../database/nfe.schema.js'
import { storedObjects } from '../../database/storage.schema.js'
import { tripDocuments } from '../../database/trip.schema.js'
import type { TripQueryable } from '../../trips/infrastructure/trip-queryable.type.js'
import type { CorrectionLetterSourcePort } from '../application/read-correction-letter.port.js'
import {
  CORRECTION_LETTER_EVENT_TYPE,
  CORRECTION_LETTER_REGISTERED_STATUS_CODES,
} from '../domain/nfe-correction-letter.constant.js'
import type {
  CorrectionLetterBadge,
  CorrectionLetterSource,
} from '../domain/nfe-correction-letter.types.js'

/** D1: carta rejeitada pela SEFAZ não vale; sem `status_code` (ainda sem retorno) segue valendo. */
const isNotRejectedLetter = or(
  isNull(nfeEvents.statusCode),
  inArray(nfeEvents.statusCode, [...CORRECTION_LETTER_REGISTERED_STATUS_CODES]),
)

/**
 * D1: a carta da nota é a de **maior sequência** — ela consolida as anteriores. Usa o índice único
 * `(company_id, target_access_key, event_type, event_sequence)`.
 */
async function findCurrentByNfeDocumentId(
  queryable: TripQueryable,
  input: { readonly companyId: string; readonly nfeDocumentId: string },
): Promise<CorrectionLetterSource | null> {
  const [row] = await queryable
    .select({
      accessKey: nfeDocuments.accessKey,
      bucket: storedObjects.bucket,
      correctionText: nfeEvents.correctionText,
      eventId: nfeEvents.id,
      objectKey: storedObjects.objectKey,
      occurredAt: nfeEvents.occurredAt,
      protocol: nfeEvents.protocol,
      registeredAt: nfeEvents.createdAt,
      sequence: nfeEvents.eventSequence,
    })
    .from(nfeEvents)
    .innerJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, nfeEvents.companyId),
        eq(nfeDocuments.accessKey, nfeEvents.targetAccessKey),
      ),
    )
    .innerJoin(
      storedObjects,
      and(
        eq(storedObjects.companyId, nfeEvents.companyId),
        eq(storedObjects.id, nfeEvents.xmlObjectId),
      ),
    )
    .where(
      and(
        eq(nfeDocuments.companyId, input.companyId),
        eq(nfeDocuments.id, input.nfeDocumentId),
        eq(nfeEvents.eventType, CORRECTION_LETTER_EVENT_TYPE),
        isNotRejectedLetter,
      ),
    )
    .orderBy(desc(nfeEvents.eventSequence))
    .limit(1)
  if (row === undefined) return null

  return {
    accessKey: row.accessKey,
    bucket: row.bucket,
    objectKey: row.objectKey,
    summary: {
      correctionText: row.correctionText,
      eventId: row.eventId,
      occurredAt: row.occurredAt.toISOString(),
      protocol: row.protocol,
      registeredAt: row.registeredAt.toISOString(),
      sequence: Number(row.sequence),
    },
  }
}

export function createDrizzleCorrectionLetterSource(
  queryable: TripQueryable,
): CorrectionLetterSourcePort {
  return {
    findCurrentForNfeDocument: (query) =>
      findCurrentByNfeDocumentId(queryable, {
        companyId: query.companyId,
        nfeDocumentId: query.documentId,
      }),
    async findCurrentForTripDocument(query) {
      const [link] = await queryable
        .select({ nfeDocumentId: tripDocuments.nfeDocumentId })
        .from(tripDocuments)
        .where(
          and(eq(tripDocuments.companyId, query.companyId), eq(tripDocuments.id, query.documentId)),
        )
        .limit(1)
      if (link?.nfeDocumentId === null || link === undefined) return null

      return findCurrentByNfeDocumentId(queryable, {
        companyId: query.companyId,
        nfeDocumentId: link.nfeDocumentId,
      })
    },
  }
}

/**
 * O selo da carta vigente de várias notas numa **única** consulta (a página da listagem, o retrato da
 * viagem) — nunca uma por nota. Mesmo recorte de `findCurrentByNfeDocumentId` (D1).
 */
export async function loadCorrectionLetterBadgesByDocumentId(
  queryable: TripQueryable,
  input: { readonly companyId: string; readonly documentIds: readonly string[] },
): Promise<ReadonlyMap<string, CorrectionLetterBadge>> {
  if (input.documentIds.length === 0) return new Map()
  const rows = await queryable
    .selectDistinctOn([nfeDocuments.id], {
      documentId: nfeDocuments.id,
      occurredAt: nfeEvents.occurredAt,
      sequence: nfeEvents.eventSequence,
    })
    .from(nfeEvents)
    .innerJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, nfeEvents.companyId),
        eq(nfeDocuments.accessKey, nfeEvents.targetAccessKey),
      ),
    )
    .where(
      and(
        eq(nfeDocuments.companyId, input.companyId),
        inArray(nfeDocuments.id, [...input.documentIds]),
        eq(nfeEvents.eventType, CORRECTION_LETTER_EVENT_TYPE),
        isNotRejectedLetter,
      ),
    )
    .orderBy(nfeDocuments.id, desc(nfeEvents.eventSequence))

  return new Map(
    rows.map((row) => [
      row.documentId,
      { occurredAt: row.occurredAt.toISOString(), sequence: Number(row.sequence) },
    ]),
  )
}

/** A mesma carta vigente, pela chave de acesso — o retrato do motorista já a traz em cada nota. */
export async function loadCorrectionLetterBadgesByAccessKey(
  queryable: TripQueryable,
  input: { readonly accessKeys: readonly string[]; readonly companyId: string },
): Promise<ReadonlyMap<string, CorrectionLetterBadge>> {
  if (input.accessKeys.length === 0) return new Map()
  const rows = await queryable
    .selectDistinctOn([nfeEvents.targetAccessKey], {
      occurredAt: nfeEvents.occurredAt,
      sequence: nfeEvents.eventSequence,
      targetAccessKey: nfeEvents.targetAccessKey,
    })
    .from(nfeEvents)
    .where(
      and(
        eq(nfeEvents.companyId, input.companyId),
        eq(nfeEvents.eventType, CORRECTION_LETTER_EVENT_TYPE),
        isNotRejectedLetter,
        inArray(nfeEvents.targetAccessKey, [...input.accessKeys]),
      ),
    )
    .orderBy(nfeEvents.targetAccessKey, desc(nfeEvents.eventSequence))

  return new Map(
    rows.map((row) => [
      row.targetAccessKey,
      { occurredAt: row.occurredAt.toISOString(), sequence: Number(row.sequence) },
    ]),
  )
}
