/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2 (D8): o envio do XML da NF-e ao cliente como fonte da linha do tempo (`nfe_xml_deliveries`). Uma linha
 * por destinatário de cada pedido, no instante do pedido, com o estado de agora (na fila, enviado, falhou, não
 * enviado) e o motivo. O endereço só sai mascarado. Escopada por `company_id` em cada junção
 * (`test/trip-schema/trip-timeline-query-tenant-safety.contract.ts`).
 */
import { and, eq, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { nfeDocuments } from '../../database/nfe.schema.js'
import { nfeXmlDeliveries } from '../../database/nfe-xml-delivery.schema.js'
import type { TripFieldChannel } from '../../database/trip.schema.js'
import { ACTIVE_MEMBERSHIP_STATUS } from '../../nfe-documents/domain/active-membership-status.constant.js'
import type { NfeXmlDeliveryChannel } from '../../shared/nfe-xml-delivery.constant.js'
import { maskEmailAddress } from '../../shared/email-address-mask.policy.js'
import type { TripTimelineRow } from '../application/trip-timeline-merge.service.js'
import { NO_EVENT_LOCATION } from '../application/trip-timeline.types.js'
import type { ReadTripTimelineParams } from '../application/trip-timeline.types.js'
import type { TripQueryable } from './trip-queryable.type.js'
import {
  constantPriority,
  formatTimelineTimestampKey,
  timelineActorIsSystem,
  timelineActorMembership,
  timelineActorProfile,
  timelineIndexablePredicate,
  timelineKeysetCondition,
  timelineOrderExpression,
} from './trip-timeline-condition.helper.js'

/**
 * O canal do pedido no vocabulário da linha do tempo: o app é o do motorista, o bot é o WhatsApp, o painel é ação do
 * escritório que não é em nome do motorista (`backoffice`); o automático não tem canal de gente (`null`).
 */
const CHANNEL_BY_NFE_XML_CHANNEL: Readonly<Record<NfeXmlDeliveryChannel, null | TripFieldChannel>> =
  {
    app: 'driver_app',
    auto: null,
    panel: 'backoffice',
    whatsapp: 'whatsapp',
  }

export async function listNfeXmlDeliveryRows(
  queryable: TripQueryable,
  params: ReadTripTimelineParams,
): Promise<readonly TripTimelineRow[]> {
  const priorityExpr = constantPriority('document.nfe_xml_sent')
  const conditions: SQL[] = [
    eq(nfeXmlDeliveries.companyId, params.companyId),
    eq(nfeXmlDeliveries.tripId, params.tripId),
  ]
  if (params.documentId !== undefined) {
    conditions.push(eq(nfeXmlDeliveries.tripDocumentId, params.documentId))
  }
  if (params.cursor !== null) {
    conditions.push(
      timelineKeysetCondition(
        nfeXmlDeliveries.createdAt,
        priorityExpr,
        nfeXmlDeliveries.id,
        params.cursor,
      ),
      timelineIndexablePredicate(nfeXmlDeliveries.createdAt, params.cursor),
    )
  }

  const rows = await queryable
    .select({
      actorName: timelineActorProfile.name,
      address: nfeXmlDeliveries.address,
      channel: nfeXmlDeliveries.channel,
      documentId: nfeXmlDeliveries.tripDocumentId,
      id: nfeXmlDeliveries.id,
      invoiceNumber: nfeDocuments.number,
      invoiceSeries: nfeDocuments.series,
      isAutomation: sql<boolean>`${nfeXmlDeliveries.requesterKind} = 'automation'`,
      isSystemActor: timelineActorIsSystem,
      occurredAt: nfeXmlDeliveries.createdAt,
      occurredAtKey: formatTimelineTimestampKey(nfeXmlDeliveries.createdAt),
      reason: nfeXmlDeliveries.reason,
      status: nfeXmlDeliveries.status,
    })
    .from(nfeXmlDeliveries)
    .innerJoin(
      nfeDocuments,
      and(
        eq(nfeDocuments.companyId, nfeXmlDeliveries.companyId),
        eq(nfeDocuments.id, nfeXmlDeliveries.nfeDocumentId),
      ),
    )
    .leftJoin(
      timelineActorMembership,
      and(
        eq(timelineActorMembership.companyId, nfeXmlDeliveries.companyId),
        eq(timelineActorMembership.userId, nfeXmlDeliveries.requestedByUserId),
        eq(timelineActorMembership.status, ACTIVE_MEMBERSHIP_STATUS),
      ),
    )
    .leftJoin(timelineActorProfile, eq(timelineActorProfile.userId, timelineActorMembership.userId))
    .where(and(...conditions))
    .orderBy(
      ...timelineOrderExpression(nfeXmlDeliveries.createdAt, priorityExpr, nfeXmlDeliveries.id),
    )
    .limit(params.limit + 1)

  return rows.map((row) => ({
    actorName: row.isAutomation ? null : (row.actorName ?? null),
    isSystemActor: row.isAutomation || row.isSystemActor === true,
    channel: CHANNEL_BY_NFE_XML_CHANNEL[row.channel],
    closeReason: null,
    document: { id: row.documentId, number: row.invoiceNumber, series: row.invoiceSeries },
    fromStatus: null,
    id: row.id,
    kind: 'document.nfe_xml_sent' as const,
    lateRegistration: false,
    ...NO_EVENT_LOCATION,
    nfeXmlDelivery: {
      addressMasked: row.address === null ? null : maskEmailAddress(row.address),
      reason: row.reason,
      status: row.status,
    },
    occurrence: null,
    occurredAt: row.occurredAt,
    occurredAtKey: row.occurredAtKey,
    onBehalfOfDriverName: null,
    recordedAt: null,
    returnReason: null,
    stop: null,
    toStatus: null,
  }))
}
