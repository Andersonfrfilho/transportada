/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2: leituras e escritas do envio do XML ao cliente, numa transação. Nenhuma decisão de negócio mora aqui
 * (isso é do caso de uso). Toda leitura filtra por `company_id` na mesma condição de cada junção.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import { resolveCompanyDisplayName } from '../../companies/domain/company-display-name.policy.js'
import {
  auditLogs,
  companyContacts,
  companyFiscalProfiles,
  CONTRACTOR_MAIL_OUTBOX_EVENT_TYPES,
  contractorMailMessages,
  contractorMailOutbox,
  contractorMailSettings,
  contractorMailThreads,
  deliveryClientContacts,
  deliveryClients,
  idempotencyRecords,
  nfeDocuments,
  nfeParticipants,
  nfeXmlDeliveries,
  storedObjects,
  tripDocuments,
  tripDrivers,
  tripStopNfeXmlRecipients,
  tripStops,
} from '../../database/database.schema.js'
import { NOTIFICATION_SCHEMA } from '../../database/notification-migration.service.js'
import {
  DELIVERY_CLIENT_CONTACT_CHANNEL,
  DELIVERY_CLIENT_NFE_XML_PURPOSE,
} from '../../shared/delivery-client-email.constant.js'
import { maskEmailAddress } from '../../shared/email-address-mask.policy.js'
import {
  NFE_XML_DELIVERY_MAIL_SUBJECT_TYPE,
  type NfeXmlDeliveryChannel,
  type NfeXmlDeliveryReason,
  type NfeXmlDeliveryStatus,
} from '../../shared/nfe-xml-delivery.constant.js'
import type {
  NfeXmlClientEmail,
  NfeXmlDeliveryRecord,
  NfeXmlDeliveryTransactionPort,
  NfeXmlDeliveryUnitOfWorkPort,
  NfeXmlDocumentFacts,
  NfeXmlIdempotencyRecord,
  NfeXmlStopFacts,
} from '../application/nfe-xml-delivery-transaction.port.js'
import type { SendNfeXmlToClientResult } from '../application/nfe-xml-delivery.port.js'
import type { NfeXmlAutomaticDocumentsPort } from '../application/send-automatic-nfe-xml.service.js'
import {
  NFE_XML_MAIL_TEMPLATE_CHANNEL,
  NFE_XML_MAIL_TEMPLATE_KEY,
  NFE_XML_MAIL_TEMPLATE_LOCALE,
  type NfeXmlMailTemplate,
} from '../domain/nfe-xml-mail.policy.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

const OPERATION = 'nfe-xml-delivery.send'
const [MESSAGE_SEND_REQUESTED_EVENT_TYPE] = CONTRACTOR_MAIL_OUTBOX_EVENT_TYPES
const CLIENT_EMAIL_AUDIT_ACTION = 'delivery-client-email.created'
const CLIENT_EMAIL_AUDIT_ENTITY_TYPE = 'delivery-client-email'
/** O escritório guarda pela permissão do envio (`occurrences.resolve`); o motorista, pela dele (`trip.report`). */
const CLIENT_EMAIL_AUDIT_PERMISSION = {
  driver: 'trip.report',
  office: 'occurrences.resolve',
} as const
/** Os estados que contam no teto diário: o pedido que pôs alguma coisa na fila (D7). */
const COUNTED_STATUSES = ['queued', 'sent', 'failed'] as const

const emitter = alias(nfeParticipants, 'nfe_xml_emitter')
const recipient = alias(nfeParticipants, 'nfe_xml_recipient')

export function createDrizzleNfeXmlDeliveryUnitOfWork(
  database: Database,
): NfeXmlDeliveryUnitOfWorkPort {
  return {
    execute: (operation) =>
      database.transaction((transaction) =>
        operation(createNfeXmlDeliveryTransactionPort(transaction)),
      ),
  }
}

/** Spec 349 T2b: os vínculos vivos da viagem que o despacho entrega ao envio automático (D12). */
export function createDrizzleNfeXmlAutomaticDocuments(
  database: Database,
): NfeXmlAutomaticDocumentsPort {
  return {
    async listLiveTripDocumentIds({ companyId, tripId }) {
      const rows = await database
        .select({ id: tripDocuments.id })
        .from(tripDocuments)
        .where(
          and(
            eq(tripDocuments.companyId, companyId),
            eq(tripDocuments.tripId, tripId),
            isNull(tripDocuments.releasedAt),
          ),
        )
        .orderBy(asc(tripDocuments.createdAt), asc(tripDocuments.id))
      return rows.map((row) => row.id)
    },
  }
}

/** O hash do token de resposta da conversa: a resposta do cliente nunca cai nela (o Reply-To é o escritório). */
function randomReplyTokenHash(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return new Bun.CryptoHasher('sha256').update(bytes).digest('hex').toLowerCase()
}

export function createNfeXmlDeliveryTransactionPort(
  transaction: Transaction,
): NfeXmlDeliveryTransactionPort {
  return {
    async findDocument({ companyId, lock, tripDocumentId }) {
      const query = transaction
        .select({
          accessKey: nfeDocuments.accessKey,
          emitterLegalName: emitter.legalName,
          emitterTradeName: emitter.tradeName,
          issuedAt: nfeDocuments.issuedAt,
          nfeDocumentId: nfeDocuments.id,
          nfeStatus: nfeDocuments.status,
          number: nfeDocuments.number,
          recipientEmail: nfeDocuments.recipientEmail,
          recipientTaxId: recipient.taxId,
          releasedAt: tripDocuments.releasedAt,
          stopId: tripDocuments.stopId,
          storedDeletedAt: storedObjects.deletedAt,
          storedSizeBytes: storedObjects.sizeBytes,
          storedStatus: storedObjects.status,
          totalValue: nfeDocuments.totalValue,
          tripDocumentId: tripDocuments.id,
          tripId: tripDocuments.tripId,
          xmlSha256: nfeDocuments.xmlSha256,
        })
        .from(tripDocuments)
        .innerJoin(
          nfeDocuments,
          and(
            eq(nfeDocuments.companyId, tripDocuments.companyId),
            eq(nfeDocuments.id, tripDocuments.nfeDocumentId),
          ),
        )
        .leftJoin(
          storedObjects,
          and(
            eq(storedObjects.companyId, nfeDocuments.companyId),
            eq(storedObjects.id, nfeDocuments.xmlObjectId),
          ),
        )
        .leftJoin(
          emitter,
          and(
            eq(emitter.companyId, nfeDocuments.companyId),
            eq(emitter.documentId, nfeDocuments.id),
            eq(emitter.role, 'emitter'),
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
        .where(and(eq(tripDocuments.companyId, companyId), eq(tripDocuments.id, tripDocumentId)))
        .limit(1)
      const [row] = lock ? await query.for('update', { of: tripDocuments }) : await query
      if (row === undefined) return null
      const facts: NfeXmlDocumentFacts = {
        accessKey: row.accessKey,
        emitterName: row.emitterTradeName ?? row.emitterLegalName ?? '',
        issuedAt: row.issuedAt,
        nfeDocumentId: row.nfeDocumentId,
        nfeStatus: row.nfeStatus,
        number: row.number,
        recipientEmail: row.recipientEmail,
        recipientTaxId: row.recipientTaxId,
        releasedAt: row.releasedAt,
        stopId: row.stopId,
        totalValue: row.totalValue,
        tripDocumentId: row.tripDocumentId,
        tripId: row.tripId,
        xmlAvailable:
          row.storedStatus !== null &&
          row.storedStatus !== 'deleted' &&
          row.storedDeletedAt === null,
        xmlSha256: row.xmlSha256,
        xmlSizeBytes: Number(row.storedSizeBytes ?? 0n),
      }
      return facts
    },

    async findStop({ companyId, stopId }): Promise<NfeXmlStopFacts | null> {
      const [stop] = await transaction
        .select({ nfeXmlRequired: tripStops.nfeXmlRequired })
        .from(tripStops)
        .where(and(eq(tripStops.companyId, companyId), eq(tripStops.id, stopId)))
        .limit(1)
      if (stop === undefined) return null
      /** O contato apagado do cadastro some da lista (referência, não FK); o WhatsApp nunca entra. */
      const rows = await transaction
        .select({
          contactAddress: deliveryClientContacts.address,
          contactChannel: deliveryClientContacts.channel,
          contactId: tripStopNfeXmlRecipients.contactId,
          contactLabel: deliveryClientContacts.label,
          id: tripStopNfeXmlRecipients.id,
          typedAddress: tripStopNfeXmlRecipients.address,
        })
        .from(tripStopNfeXmlRecipients)
        .leftJoin(
          deliveryClientContacts,
          and(
            eq(deliveryClientContacts.companyId, tripStopNfeXmlRecipients.companyId),
            eq(deliveryClientContacts.id, tripStopNfeXmlRecipients.contactId),
          ),
        )
        .where(
          and(
            eq(tripStopNfeXmlRecipients.companyId, companyId),
            eq(tripStopNfeXmlRecipients.stopId, stopId),
          ),
        )
        .orderBy(asc(tripStopNfeXmlRecipients.createdAt), asc(tripStopNfeXmlRecipients.id))
      return {
        nfeXmlRequired: stop.nfeXmlRequired,
        recipients: rows.flatMap((row): NfeXmlStopFacts['recipients'] => {
          if (row.contactId === null) {
            return row.typedAddress === null
              ? []
              : [{ address: row.typedAddress, contactId: null, id: row.id, label: null }]
          }
          if (
            row.contactAddress === null ||
            row.contactChannel !== DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL
          ) {
            return []
          }
          return [
            {
              address: row.contactAddress,
              contactId: row.contactId,
              id: row.id,
              label: row.contactLabel === '' || row.contactLabel === null ? null : row.contactLabel,
            },
          ]
        }),
      }
    },

    async findClient({ companyId, taxId }) {
      const [row] = await transaction
        .select({ needsNfeXml: deliveryClients.needsNfeXml, taxId: deliveryClients.taxId })
        .from(deliveryClients)
        .where(and(eq(deliveryClients.companyId, companyId), eq(deliveryClients.taxId, taxId)))
        .limit(1)
      return row ?? null
    },

    async listClientNfeXmlEmails({ companyId, taxId }): Promise<readonly NfeXmlClientEmail[]> {
      return transaction
        .select({
          address: deliveryClientContacts.address,
          id: deliveryClientContacts.id,
          label: deliveryClientContacts.label,
        })
        .from(deliveryClientContacts)
        .where(
          and(
            eq(deliveryClientContacts.companyId, companyId),
            eq(deliveryClientContacts.taxId, taxId),
            eq(deliveryClientContacts.channel, DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL),
            eq(deliveryClientContacts.purpose, DELIVERY_CLIENT_NFE_XML_PURPOSE),
          ),
        )
        .orderBy(asc(deliveryClientContacts.createdAt), asc(deliveryClientContacts.id))
    },

    async findClientEmail({ companyId, contactId, taxId }) {
      const [row] = await transaction
        .select({
          address: deliveryClientContacts.address,
          id: deliveryClientContacts.id,
          label: deliveryClientContacts.label,
        })
        .from(deliveryClientContacts)
        .where(
          and(
            eq(deliveryClientContacts.companyId, companyId),
            eq(deliveryClientContacts.id, contactId),
            eq(deliveryClientContacts.taxId, taxId),
            eq(deliveryClientContacts.channel, DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL),
          ),
        )
        .limit(1)
      return row ?? null
    },

    /** O único é sem caixa: um envio concorrente do mesmo cliente cai no `DO NOTHING` e devolve o que existe. */
    async saveClientNfeXmlEmail(params) {
      const [created] = await transaction
        .insert(deliveryClientContacts)
        .values({
          address: params.address,
          channel: DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL,
          companyId: params.companyId,
          createdByKind: params.authorKind,
          createdByUserId: params.actorUserId,
          purpose: DELIVERY_CLIENT_NFE_XML_PURPOSE,
          taxId: params.taxId,
        })
        .onConflictDoNothing()
        .returning({ id: deliveryClientContacts.id })
      if (created === undefined) {
        const [existing] = await transaction
          .select({ id: deliveryClientContacts.id })
          .from(deliveryClientContacts)
          .where(
            and(
              eq(deliveryClientContacts.companyId, params.companyId),
              eq(deliveryClientContacts.taxId, params.taxId),
              eq(deliveryClientContacts.channel, DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL),
              eq(deliveryClientContacts.purpose, DELIVERY_CLIENT_NFE_XML_PURPOSE),
              sql`lower(${deliveryClientContacts.address}) = lower(${params.address})`,
            ),
          )
          .limit(1)
        if (existing === undefined) throw new Error('NFE_XML_CLIENT_EMAIL_NOT_PERSISTED')
        return existing.id
      }
      await transaction.insert(auditLogs).values({
        action: CLIENT_EMAIL_AUDIT_ACTION,
        actorUserId: params.actorUserId,
        companyId: params.companyId,
        correlationId: params.correlationId,
        entityId: created.id,
        entityType: CLIENT_EMAIL_AUDIT_ENTITY_TYPE,
        metadata: {
          addressMasked: maskEmailAddress(params.address),
          authorKind: params.authorKind,
          purpose: DELIVERY_CLIENT_NFE_XML_PURPOSE,
          source: 'nfe_xml_delivery',
        },
        permission: CLIENT_EMAIL_AUDIT_PERMISSION[params.authorKind],
        targetId: created.id,
        targetType: CLIENT_EMAIL_AUDIT_ENTITY_TYPE,
      })
      return created.id
    },

    async listDeliveries({ companyId, nfeDocumentId }): Promise<readonly NfeXmlDeliveryRecord[]> {
      const rows = await transaction
        .select({
          address: nfeXmlDeliveries.address,
          attempt: nfeXmlDeliveries.attempt,
          channel: nfeXmlDeliveries.channel,
          createdAt: nfeXmlDeliveries.createdAt,
          deliveryKey: nfeXmlDeliveries.deliveryKey,
          id: nfeXmlDeliveries.id,
          reason: nfeXmlDeliveries.reason,
          sentAt: nfeXmlDeliveries.sentAt,
          status: nfeXmlDeliveries.status,
        })
        .from(nfeXmlDeliveries)
        .where(
          and(
            eq(nfeXmlDeliveries.companyId, companyId),
            eq(nfeXmlDeliveries.nfeDocumentId, nfeDocumentId),
          ),
        )
        .orderBy(desc(nfeXmlDeliveries.createdAt), desc(nfeXmlDeliveries.id))
      return rows.map((row) => ({
        ...row,
        channel: row.channel as NfeXmlDeliveryChannel,
        reason: row.reason as NfeXmlDeliveryReason | null,
        status: row.status as NfeXmlDeliveryStatus,
      }))
    },

    async countRequestsSince({ companyId, nfeDocumentId, since }) {
      const [row] = await transaction
        .select({ total: sql<number>`count(distinct ${nfeXmlDeliveries.requestId})::int` })
        .from(nfeXmlDeliveries)
        .where(
          and(
            eq(nfeXmlDeliveries.companyId, companyId),
            eq(nfeXmlDeliveries.nfeDocumentId, nfeDocumentId),
            gte(nfeXmlDeliveries.createdAt, since),
            inArray(nfeXmlDeliveries.status, [...COUNTED_STATUSES]),
          ),
        )
      return Number(row?.total ?? 0)
    },

    async findMailSettings({ companyId }) {
      const [row] = await transaction
        .select({
          id: contractorMailSettings.id,
          senderAddress: contractorMailSettings.senderAddress,
          sendingVerifiedAt: contractorMailSettings.sendingVerifiedAt,
        })
        .from(contractorMailSettings)
        .where(eq(contractorMailSettings.companyId, companyId))
        .limit(1)
      return row
    },

    /** A versão ativa mais alta do modelo; SQL parametrizado, não a tabela do pacote (mesma razão da 271). */
    async findMailTemplate({ companyId }): Promise<NfeXmlMailTemplate | undefined> {
      const rows = await transaction.execute<{
        readonly body: string
        readonly key: string
        readonly subject: null | string
        readonly version: number | string
      }>(sql`
        select t.key, t.version, t.subject, t.body
        from ${sql.identifier(NOTIFICATION_SCHEMA)}.templates as t
        where t.company_id = ${companyId}::uuid
          and t.key = ${NFE_XML_MAIL_TEMPLATE_KEY}
          and t.channel = ${NFE_XML_MAIL_TEMPLATE_CHANNEL}
          and t.locale = ${NFE_XML_MAIL_TEMPLATE_LOCALE}
          and t.active
        order by t.version desc
        limit 1`)
      const [row] = rows
      if (row === undefined) return undefined
      return {
        body: row.body,
        key: row.key,
        subject: row.subject ?? '',
        version: Number(row.version),
      }
    },

    async findCarrierName({ companyId }) {
      const [row] = await transaction
        .select({
          displayNameMode: companyFiscalProfiles.displayNameMode,
          legalName: companyFiscalProfiles.legalName,
          tradeName: companyFiscalProfiles.tradeName,
        })
        .from(companyFiscalProfiles)
        .where(eq(companyFiscalProfiles.companyId, companyId))
        .limit(1)
      return row === undefined ? '' : resolveCompanyDisplayName(row)
    },

    async findOfficeContact({ companyId }) {
      const rows = await transaction
        .select({ kind: companyContacts.kind, value: companyContacts.value })
        .from(companyContacts)
        .where(eq(companyContacts.companyId, companyId))
        .orderBy(
          asc(companyContacts.position),
          asc(companyContacts.createdAt),
          asc(companyContacts.id),
        )
      const registered =
        rows.find((row) => row.kind === 'email')?.value ??
        rows.find((row) => row.kind === 'phone')?.value
      if (registered !== undefined) return registered
      const [settings] = await transaction
        .select({ senderAddress: contractorMailSettings.senderAddress })
        .from(contractorMailSettings)
        .where(eq(contractorMailSettings.companyId, companyId))
        .limit(1)
      return settings?.senderAddress ?? ''
    },

    async findDriverName({ companyId, driverId, tripId }) {
      const rows = await transaction
        .select({
          driverId: tripDrivers.driverId,
          driverName: tripDrivers.driverName,
          role: tripDrivers.role,
        })
        .from(tripDrivers)
        .where(and(eq(tripDrivers.companyId, companyId), eq(tripDrivers.tripId, tripId)))
        .orderBy(asc(tripDrivers.createdAt), asc(tripDrivers.id))
      const requested =
        driverId === null ? undefined : rows.find((row) => row.driverId === driverId)
      return (requested ?? rows.find((row) => row.role === 'driver') ?? rows[0])?.driverName ?? ''
    },

    async recordMail(params) {
      await transaction.insert(contractorMailThreads).values({
        companyId: params.companyId,
        contractorId: null,
        id: params.threadId,
        replyTokenHash: randomReplyTokenHash(),
        subjectId: params.threadId,
        subjectType: NFE_XML_DELIVERY_MAIL_SUBJECT_TYPE,
      })
      const [message] = await transaction
        .insert(contractorMailMessages)
        .values({
          actorUserId: params.actorUserId,
          bodyHtml: params.bodyHtml,
          bodyText: params.bodyText,
          companyId: params.companyId,
          deliveryStatus: 'queued',
          direction: 'outbound',
          fromAddress: params.fromAddress,
          notificationTemplateKey: params.templateKey,
          notificationTemplateVersion: params.templateVersion,
          subject: params.subject,
          threadId: params.threadId,
          toAddresses: [params.toAddress],
        })
        .returning({ id: contractorMailMessages.id })
      if (message === undefined) throw new Error('NFE_XML_MAIL_MESSAGE_NOT_PERSISTED')
      await transaction.insert(contractorMailOutbox).values({
        companyId: params.companyId,
        correlationId: params.correlationId,
        eventType: MESSAGE_SEND_REQUESTED_EVENT_TYPE,
        messageId: message.id,
        payload: {},
      })
      return { messageId: message.id }
    },

    async recordDelivery(params) {
      const [row] = await transaction
        .insert(nfeXmlDeliveries)
        .values({
          address: params.address,
          addressSource: params.addressSource,
          attempt: params.attempt,
          channel: params.channel,
          companyId: params.companyId,
          contactId: params.contactId,
          deliveryKey: params.deliveryKey,
          id: params.id,
          mailMessageId: params.mailMessageId,
          nfeDocumentId: params.nfeDocumentId,
          reason: params.reason,
          requestId: params.requestId,
          requestedByUserId: params.requestedByUserId,
          requesterKind: params.requesterKind,
          status: params.status,
          stopId: params.stopId,
          tripDocumentId: params.tripDocumentId,
          tripId: params.tripId,
          xmlSha256: params.xmlSha256,
        })
        .returning({ createdAt: nfeXmlDeliveries.createdAt })
      if (row === undefined) throw new Error('NFE_XML_DELIVERY_NOT_PERSISTED')
      return row
    },

    async findIdempotency({ companyId, idempotencyKey }): Promise<NfeXmlIdempotencyRecord | null> {
      await acquireAdvisoryLock(transaction, ['nfe-xml-delivery', companyId, idempotencyKey])
      const [row] = await transaction
        .select({
          fingerprint: idempotencyRecords.requestFingerprint,
          response: idempotencyRecords.response,
        })
        .from(idempotencyRecords)
        .where(
          and(
            eq(idempotencyRecords.companyId, companyId),
            eq(idempotencyRecords.operation, OPERATION),
            eq(idempotencyRecords.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1)
      if (row === undefined) return null
      return {
        fingerprint: row.fingerprint,
        response: row.response as SendNfeXmlToClientResult,
      }
    },

    async saveIdempotency({ companyId, fingerprint, idempotencyKey, response }) {
      await transaction.insert(idempotencyRecords).values({
        companyId,
        idempotencyKey,
        operation: OPERATION,
        requestFingerprint: fingerprint,
        response,
        status: 'succeeded',
      })
    },
  }
}

async function acquireAdvisoryLock(
  transaction: Transaction,
  fields: readonly string[],
): Promise<void> {
  const encoded = new TextEncoder().encode(JSON.stringify(fields))
  const digest = await crypto.subtle.digest('SHA-256', encoded)
  const lockId = new DataView(digest).getBigInt64(0, false)
  await transaction.execute(sql`select pg_advisory_xact_lock(${lockId})`)
}
