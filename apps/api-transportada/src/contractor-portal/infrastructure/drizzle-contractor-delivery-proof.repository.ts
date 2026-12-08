/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Comprovantes de entrega das notas do contratante. A nota entra pelo mesmo recorte das outras
 * leituras do portal (empresa + `scope.taxIds` como emitente ou destinatário); o comprovante chega
 * pela nota, por qualquer vínculo dela com viagem (a reentrega deixa o vínculo antigo liberado).
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, desc, eq, exists, inArray, isNull, ne, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import { nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { storedObjects } from '../../database/storage.schema.js'
import {
  TRIP_DELIVERY_PROOF_CANHOTO_REJECTED_REVIEW,
  tripDeliveryProofs,
  tripDocuments,
  tripStopEvents,
  tripStops,
  trips,
} from '../../database/trip.schema.js'
import type {
  ContractorDeliveryProofPort,
  ContractorProofNote,
  ContractorProofNoteFilter,
  ContractorProofRecord,
} from '../application/contractor-delivery-proof.types.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import type { ContractorScope } from '../domain/contractor-scope.policy.js'
import {
  buildDeliverySearchCondition,
  buildNumberRangeCondition,
  buildPeriodCondition,
  buildStatusCondition,
} from './contractor-delivery-stage.support.js'
import { buildAdvancedFilterCondition } from './contractor-proof-advanced-filter.sql.js'
import { CONTRACTOR_ROLES } from './contractor-delivery.query.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const proofLink = alias(tripDocuments, 'proof_link')
const thumbnail = alias(storedObjects, 'proof_thumbnail')
const recipient = alias(nfeParticipants, 'proof_recipient')

export class DrizzleContractorDeliveryProofRepository implements ContractorDeliveryProofPort {
  public constructor(private readonly database: Database) {}

  public async findDocumentId(input: {
    readonly accessKey: string
    readonly companyId: string
    readonly scope: ContractorScope
  }): Promise<string | null> {
    const [row] = await this.database
      .select({ id: nfeDocuments.id })
      .from(nfeDocuments)
      .where(
        and(
          eq(nfeDocuments.companyId, input.companyId),
          eq(nfeDocuments.accessKey, input.accessKey),
          this.isWithinScope(input.scope),
        ),
      )
      .limit(1)
    return row?.id ?? null
  }

  public async listDocumentProofs(input: {
    readonly companyId: string
    readonly nfeDocumentIds: readonly string[]
  }): Promise<readonly ContractorProofRecord[]> {
    if (input.nfeDocumentIds.length === 0) return []

    const rows = await this.database
      .select({
        bucket: storedObjects.bucket,
        createdAt: tripDeliveryProofs.createdAt,
        kind: tripDeliveryProofs.kind,
        mimeType: storedObjects.mimeType,
        nfeDocumentId: proofLink.nfeDocumentId,
        objectKey: storedObjects.objectKey,
        thumbnailBucket: thumbnail.bucket,
        thumbnailMimeType: thumbnail.mimeType,
        thumbnailObjectKey: thumbnail.objectKey,
      })
      .from(tripDeliveryProofs)
      .innerJoin(
        tripStopEvents,
        and(
          eq(tripStopEvents.companyId, tripDeliveryProofs.companyId),
          eq(tripStopEvents.id, tripDeliveryProofs.stopEventId),
        ),
      )
      .innerJoin(
        proofLink,
        and(
          eq(proofLink.companyId, tripStopEvents.companyId),
          eq(proofLink.id, tripStopEvents.tripDocumentId),
        ),
      )
      .innerJoin(
        storedObjects,
        and(
          eq(storedObjects.companyId, tripDeliveryProofs.companyId),
          eq(storedObjects.id, tripDeliveryProofs.objectId),
        ),
      )
      .leftJoin(
        thumbnail,
        and(
          eq(thumbnail.companyId, tripDeliveryProofs.companyId),
          eq(thumbnail.id, tripDeliveryProofs.thumbnailObjectId),
        ),
      )
      .where(
        and(
          eq(tripDeliveryProofs.companyId, input.companyId),
          inArray(proofLink.nfeDocumentId, [...input.nfeDocumentIds]),
          ne(tripDeliveryProofs.canhotoReview, TRIP_DELIVERY_PROOF_CANHOTO_REJECTED_REVIEW),
        ),
      )
      .orderBy(asc(tripDeliveryProofs.createdAt), asc(tripDeliveryProofs.id))

    return rows.flatMap((row) => {
      if (row.nfeDocumentId === null) return []
      return [toProofRecord({ ...row, nfeDocumentId: row.nfeDocumentId })]
    })
  }

  public async listPeriodNotes(input: {
    readonly companyId: string
    readonly filter: ContractorProofNoteFilter
    readonly limit: number
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<readonly ContractorProofNote[]> {
    const rows = await this.database
      .select({
        accessKey: nfeDocuments.accessKey,
        deliveredAt: tripDocuments.deliveredAt,
        nfeDocumentId: nfeDocuments.id,
        number: nfeDocuments.number,
        recipientLegalName: recipient.legalName,
        recipientTradeName: recipient.tradeName,
        returnedAt: tripDocuments.returnedAt,
        series: nfeDocuments.series,
      })
      .from(nfeDocuments)
      .leftJoin(
        tripDocuments,
        and(
          eq(tripDocuments.companyId, nfeDocuments.companyId),
          eq(tripDocuments.nfeDocumentId, nfeDocuments.id),
          isNull(tripDocuments.releasedAt),
        ),
      )
      .leftJoin(
        trips,
        and(eq(trips.companyId, tripDocuments.companyId), eq(trips.id, tripDocuments.tripId)),
      )
      .leftJoin(
        tripStops,
        and(
          eq(tripStops.companyId, tripDocuments.companyId),
          eq(tripStops.id, tripDocuments.stopId),
        ),
      )
      .leftJoin(
        recipient,
        and(
          eq(recipient.companyId, nfeDocuments.companyId),
          eq(recipient.documentId, nfeDocuments.id),
          eq(recipient.role, 'recipient'),
        ),
      )
      .where(
        and(
          eq(nfeDocuments.companyId, input.companyId),
          this.isWithinScope(input.scope),
          this.hasVisibleProof(),
          buildPeriodCondition(input.period),
          input.filter.status === undefined
            ? undefined
            : buildStatusCondition(input.filter.status, input.filter.now),
          input.filter.advanced === undefined
            ? undefined
            : buildAdvancedFilterCondition(input.filter.advanced),
          buildNumberRangeCondition(input.filter.numberFrom, input.filter.numberTo),
          buildDeliverySearchCondition({
            recipientCity: sql`(select a.city from nfe_addresses a where a.company_id = ${recipient.companyId} and a.participant_id = ${recipient.id} order by a.created_at, a.id limit 1)`,
            recipientLegalName: recipient.legalName,
            recipientTradeName: recipient.tradeName,
            term: input.filter.search ?? '',
          }),
        ),
      )
      .orderBy(desc(nfeDocuments.issuedAt), desc(nfeDocuments.accessKey))
      .limit(input.limit)

    const seen = new Set<string>()
    return rows.flatMap((row) => {
      if (seen.has(row.nfeDocumentId)) return []
      seen.add(row.nfeDocumentId)
      return [
        {
          accessKey: row.accessKey,
          deliveredAt: row.deliveredAt,
          nfeDocumentId: row.nfeDocumentId,
          number: row.number,
          recipientName: (row.recipientLegalName ?? row.recipientTradeName)?.trim() || null,
          returnedAt: row.returnedAt,
          series: row.series,
        },
      ]
    })
  }

  /** `exists`, não junção: a nota em que o contratante é emitente e destinatário conta uma vez. */
  private isWithinScope(scope: ContractorScope): SQL {
    return exists(
      this.database
        .select({ one: nfeParticipants.id })
        .from(nfeParticipants)
        .where(
          and(
            eq(nfeParticipants.companyId, nfeDocuments.companyId),
            eq(nfeParticipants.documentId, nfeDocuments.id),
            inArray(nfeParticipants.role, [...CONTRACTOR_ROLES]),
            inArray(nfeParticipants.taxId, [...scope.taxIds]),
          ),
        ),
    )
  }

  private hasVisibleProof(): SQL {
    return exists(
      this.database
        .select({ one: tripDeliveryProofs.id })
        .from(tripDeliveryProofs)
        .innerJoin(
          tripStopEvents,
          and(
            eq(tripStopEvents.companyId, tripDeliveryProofs.companyId),
            eq(tripStopEvents.id, tripDeliveryProofs.stopEventId),
          ),
        )
        .innerJoin(
          proofLink,
          and(
            eq(proofLink.companyId, tripStopEvents.companyId),
            eq(proofLink.id, tripStopEvents.tripDocumentId),
          ),
        )
        .where(
          and(
            eq(tripDeliveryProofs.companyId, nfeDocuments.companyId),
            eq(proofLink.nfeDocumentId, nfeDocuments.id),
            ne(tripDeliveryProofs.canhotoReview, TRIP_DELIVERY_PROOF_CANHOTO_REJECTED_REVIEW),
          ),
        ),
    )
  }
}

function toProofRecord(row: {
  readonly bucket: string
  readonly createdAt: Date
  readonly kind: ContractorProofRecord['kind']
  readonly mimeType: string
  readonly nfeDocumentId: string
  readonly objectKey: string
  readonly thumbnailBucket: string | null
  readonly thumbnailMimeType: string | null
  readonly thumbnailObjectKey: string | null
}): ContractorProofRecord {
  const { thumbnailBucket, thumbnailMimeType, thumbnailObjectKey } = row
  return {
    createdAt: row.createdAt,
    kind: row.kind,
    nfeDocumentId: row.nfeDocumentId,
    original: { bucket: row.bucket, mimeType: row.mimeType, objectKey: row.objectKey },
    thumbnail:
      thumbnailBucket === null || thumbnailMimeType === null || thumbnailObjectKey === null
        ? null
        : { bucket: thumbnailBucket, mimeType: thumbnailMimeType, objectKey: thumbnailObjectKey },
  }
}
