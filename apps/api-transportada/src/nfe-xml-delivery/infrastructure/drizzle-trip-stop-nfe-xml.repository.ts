/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, count, eq, inArray, notInArray, sql } from 'drizzle-orm'

import { deliveryClientContacts } from '../../database/delivery-client-contact.schema.js'
import { deliveryClients } from '../../database/delivery-client.schema.js'
import { auditLogs } from '../../database/fiscal-operation.schema.js'
import { nfeParticipants } from '../../database/nfe.schema.js'
import { tripStopNfeXmlRecipients } from '../../database/nfe-xml-delivery.schema.js'
import { tripDocuments, trips, tripStops } from '../../database/trip.schema.js'
import { DeliveryClientEmailLimitReachedError } from '../../delivery-clients/domain/delivery-client.error.js'
import { maskEmailAddress } from '../../shared/email-address-mask.policy.js'
import {
  DELIVERY_CLIENT_CONTACT_CHANNEL,
  DELIVERY_CLIENT_EMAIL_MAX_PER_PURPOSE,
  DELIVERY_CLIENT_NFE_XML_PURPOSE,
} from '../../shared/delivery-client-email.constant.js'
import {
  TripStopNfeXmlClientMissingError,
  TripStopNfeXmlClosedError,
  TripStopNfeXmlContactInvalidError,
  type TripStopNfeXml,
  type TripStopNfeXmlActor,
  type TripStopNfeXmlPort,
  type TripStopNfeXmlRecipient,
  type TripStopNfeXmlWrite,
} from '../application/trip-stop-nfe-xml.port.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']
type Reader = Pick<Database, 'select'>
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

const RECIPIENT_ROLE = 'recipient'
const AUDIT_ENTITY_TYPE = 'trip_stop_nfe_xml'
const AUDIT_ACTION = 'trip-stop-nfe-xml.updated'
const AUDIT_PERMISSION = 'trip.manage'
/** A parada só aceita mudança antes de a viagem sair (o automático da D12 sai no despacho). */
const OPEN_TRIP_STATUSES = [
  'awaiting_crew',
  'draft',
  'route_planned',
  'separating',
  'loading',
] as const

export class DrizzleTripStopNfeXmlRepository implements TripStopNfeXmlPort {
  public constructor(private readonly database: Database) {}

  public async listByTrip(input: {
    readonly companyId: string
    readonly tripId: string
  }): Promise<readonly TripStopNfeXml[] | null> {
    const [trip] = await this.database
      .select({ id: trips.id })
      .from(trips)
      .where(and(eq(trips.companyId, input.companyId), eq(trips.id, input.tripId)))
      .limit(1)
    if (trip === undefined) return null

    return loadStops(this.database, input)
  }

  public async save(input: {
    readonly actor: TripStopNfeXmlActor
    readonly stopId: string
    readonly tripId: string
    readonly values: TripStopNfeXmlWrite
  }): Promise<TripStopNfeXml | null> {
    const { actor, values } = input

    return this.database.transaction(async (transaction) => {
      const [stop] = await transaction
        .select({ status: trips.status })
        .from(tripStops)
        .innerJoin(
          trips,
          and(eq(trips.companyId, tripStops.companyId), eq(trips.id, tripStops.tripId)),
        )
        .where(
          and(
            eq(tripStops.companyId, actor.companyId),
            eq(tripStops.tripId, input.tripId),
            eq(tripStops.id, input.stopId),
          ),
        )
        .for('update', { of: tripStops })
        .limit(1)
      if (stop === undefined) return null
      if (!(OPEN_TRIP_STATUSES as readonly string[]).includes(stop.status)) {
        throw new TripStopNfeXmlClosedError()
      }

      const [current] = await loadStops(transaction, {
        companyId: actor.companyId,
        stopId: input.stopId,
        tripId: input.tripId,
      })
      const taxId = await findStopTaxId(transaction, actor, input)

      if (values.contactIds.length > 0) {
        const valid =
          taxId === null
            ? []
            : await transaction
                .select({ id: deliveryClientContacts.id })
                .from(deliveryClientContacts)
                .where(
                  and(
                    eq(deliveryClientContacts.companyId, actor.companyId),
                    eq(deliveryClientContacts.taxId, taxId),
                    eq(deliveryClientContacts.channel, DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL),
                    inArray(deliveryClientContacts.id, [...values.contactIds]),
                  ),
                )
        if (valid.length !== values.contactIds.length) throw new TripStopNfeXmlContactInvalidError()
      }

      await transaction
        .update(tripStops)
        .set({ nfeXmlRequired: values.required, updatedAt: new Date() })
        .where(and(eq(tripStops.companyId, actor.companyId), eq(tripStops.id, input.stopId)))
      const kept =
        values.keepRecipientIds.length === 0
          ? []
          : await transaction
              .select({
                contactId: tripStopNfeXmlRecipients.contactId,
                id: tripStopNfeXmlRecipients.id,
              })
              .from(tripStopNfeXmlRecipients)
              .where(
                and(
                  eq(tripStopNfeXmlRecipients.companyId, actor.companyId),
                  eq(tripStopNfeXmlRecipients.stopId, input.stopId),
                  inArray(tripStopNfeXmlRecipients.id, [...values.keepRecipientIds]),
                ),
              )
      if (kept.length !== values.keepRecipientIds.length)
        throw new TripStopNfeXmlContactInvalidError()
      await transaction.delete(tripStopNfeXmlRecipients).where(
        and(
          eq(tripStopNfeXmlRecipients.companyId, actor.companyId),
          eq(tripStopNfeXmlRecipients.stopId, input.stopId),
          kept.length === 0
            ? undefined
            : notInArray(
                tripStopNfeXmlRecipients.id,
                kept.map((row) => row.id),
              ),
        ),
      )
      const alreadyKept = new Set(kept.map((row) => row.contactId))
      const rows = [
        ...values.contactIds
          .filter((contactId) => !alreadyKept.has(contactId))
          .map((contactId) => ({ contactId })),
        ...values.addresses.map((address) => ({ address })),
      ]
      if (rows.length > 0) {
        await transaction.insert(tripStopNfeXmlRecipients).values(
          rows.map((row) => ({
            ...row,
            companyId: actor.companyId,
            createdByUserId: actor.userId,
            stopId: input.stopId,
          })),
        )
      }

      if (values.saveToClient) await saveToClient(transaction, { actor, taxId, values })

      await transaction.insert(auditLogs).values({
        action: AUDIT_ACTION,
        actorUserId: actor.userId,
        afterSnapshot: {
          addressesMasked: values.addresses.map(maskEmailAddress),
          contacts: values.contactIds.length,
          required: values.required,
          saveToClient: values.saveToClient,
        },
        beforeSnapshot: current === undefined ? null : { required: current.required },
        companyId: actor.companyId,
        correlationId: actor.correlationId,
        entityId: input.stopId,
        entityType: AUDIT_ENTITY_TYPE,
        metadata: {},
        permission: AUDIT_PERMISSION,
        targetId: input.stopId,
        targetType: AUDIT_ENTITY_TYPE,
      })

      const [saved] = await loadStops(transaction, {
        companyId: actor.companyId,
        stopId: input.stopId,
        tripId: input.tripId,
      })
      return saved ?? null
    })
  }
}

/** D2: "guardar no cadastro" — a escolha e os e-mails novos vão para o cliente, no limite de 10 do tipo. */
async function saveToClient(
  transaction: Transaction,
  input: {
    readonly actor: TripStopNfeXmlActor
    readonly taxId: string | null
    readonly values: TripStopNfeXmlWrite
  },
): Promise<void> {
  const { actor, taxId, values } = input
  if (taxId === null) throw new TripStopNfeXmlClientMissingError()

  const [client] = await transaction
    .select({ id: deliveryClients.id })
    .from(deliveryClients)
    .where(and(eq(deliveryClients.companyId, actor.companyId), eq(deliveryClients.taxId, taxId)))
    .for('update')
    .limit(1)
  if (client === undefined) throw new TripStopNfeXmlClientMissingError()

  if (values.required !== null) {
    await transaction
      .update(deliveryClients)
      .set({ needsNfeXml: values.required, updatedAt: new Date() })
      .where(eq(deliveryClients.id, client.id))
  }

  for (const address of values.addresses) {
    const where = and(
      eq(deliveryClientContacts.companyId, actor.companyId),
      eq(deliveryClientContacts.taxId, taxId),
      eq(deliveryClientContacts.channel, DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL),
      eq(deliveryClientContacts.purpose, DELIVERY_CLIENT_NFE_XML_PURPOSE),
    )
    const [duplicate] = await transaction
      .select({ id: deliveryClientContacts.id })
      .from(deliveryClientContacts)
      .where(and(where, sql`lower(${deliveryClientContacts.address}) = lower(${address})`))
      .limit(1)
    if (duplicate !== undefined) continue
    const [total] = await transaction
      .select({ value: count() })
      .from(deliveryClientContacts)
      .where(where)
    if ((total?.value ?? 0) >= DELIVERY_CLIENT_EMAIL_MAX_PER_PURPOSE) {
      throw new DeliveryClientEmailLimitReachedError(DELIVERY_CLIENT_EMAIL_MAX_PER_PURPOSE)
    }
    await transaction.insert(deliveryClientContacts).values({
      address,
      channel: DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL,
      companyId: actor.companyId,
      createdByKind: 'office',
      createdByUserId: actor.userId,
      purpose: DELIVERY_CLIENT_NFE_XML_PURPOSE,
      taxId,
    })
  }
}

/** A parada é de um cliente só (spec 197): o destinatário das notas vivas dela. Menor documento, por determinismo. */
async function findStopTaxId(
  reader: Reader,
  actor: TripStopNfeXmlActor,
  input: { readonly stopId: string },
): Promise<string | null> {
  const [row] = await reader
    .select({ taxId: nfeParticipants.taxId })
    .from(tripDocuments)
    .innerJoin(
      nfeParticipants,
      and(
        eq(nfeParticipants.companyId, tripDocuments.companyId),
        eq(nfeParticipants.documentId, tripDocuments.nfeDocumentId),
        eq(nfeParticipants.role, RECIPIENT_ROLE),
      ),
    )
    .where(
      and(
        eq(tripDocuments.companyId, actor.companyId),
        eq(tripDocuments.stopId, input.stopId),
        sql`${tripDocuments.releasedAt} is null`,
      ),
    )
    .orderBy(asc(nfeParticipants.taxId))
    .limit(1)
  return row?.taxId ?? null
}

async function loadStops(
  reader: Reader,
  input: { readonly companyId: string; readonly stopId?: string; readonly tripId: string },
): Promise<readonly TripStopNfeXml[]> {
  const stops = await reader
    .select({ id: tripStops.id, required: tripStops.nfeXmlRequired })
    .from(tripStops)
    .where(
      and(
        eq(tripStops.companyId, input.companyId),
        eq(tripStops.tripId, input.tripId),
        input.stopId === undefined ? undefined : eq(tripStops.id, input.stopId),
      ),
    )
    .orderBy(asc(tripStops.sequence))
  if (stops.length === 0) return []
  const stopIds = stops.map((stop) => stop.id)

  const taxRows = await reader
    .select({ stopId: tripDocuments.stopId, taxId: nfeParticipants.taxId })
    .from(tripDocuments)
    .innerJoin(
      nfeParticipants,
      and(
        eq(nfeParticipants.companyId, tripDocuments.companyId),
        eq(nfeParticipants.documentId, tripDocuments.nfeDocumentId),
        eq(nfeParticipants.role, RECIPIENT_ROLE),
      ),
    )
    .where(
      and(
        eq(tripDocuments.companyId, input.companyId),
        inArray(tripDocuments.stopId, stopIds),
        sql`${tripDocuments.releasedAt} is null`,
      ),
    )
    .orderBy(asc(nfeParticipants.taxId))
  const taxByStop = new Map<string, string>()
  for (const row of taxRows) {
    if (row.stopId !== null && row.taxId !== null && !taxByStop.has(row.stopId)) {
      taxByStop.set(row.stopId, row.taxId)
    }
  }
  const taxIds = [...new Set(taxByStop.values())]

  const clients =
    taxIds.length === 0
      ? []
      : await reader
          .select({
            displayName: deliveryClients.displayName,
            needsNfeXml: deliveryClients.needsNfeXml,
            taxId: deliveryClients.taxId,
          })
          .from(deliveryClients)
          .where(
            and(
              eq(deliveryClients.companyId, input.companyId),
              inArray(deliveryClients.taxId, taxIds),
            ),
          )
  const contacts =
    taxIds.length === 0
      ? []
      : await reader
          .select({
            address: deliveryClientContacts.address,
            id: deliveryClientContacts.id,
            purpose: deliveryClientContacts.purpose,
            taxId: deliveryClientContacts.taxId,
          })
          .from(deliveryClientContacts)
          .where(
            and(
              eq(deliveryClientContacts.companyId, input.companyId),
              eq(deliveryClientContacts.channel, DELIVERY_CLIENT_CONTACT_CHANNEL.EMAIL),
              inArray(deliveryClientContacts.taxId, taxIds),
            ),
          )
          .orderBy(asc(deliveryClientContacts.createdAt))
  const overrides = await reader
    .select({
      address: tripStopNfeXmlRecipients.address,
      contactId: tripStopNfeXmlRecipients.contactId,
      id: tripStopNfeXmlRecipients.id,
      stopId: tripStopNfeXmlRecipients.stopId,
    })
    .from(tripStopNfeXmlRecipients)
    .where(
      and(
        eq(tripStopNfeXmlRecipients.companyId, input.companyId),
        inArray(tripStopNfeXmlRecipients.stopId, stopIds),
      ),
    )
    .orderBy(asc(tripStopNfeXmlRecipients.createdAt))
  const contactById = new Map(contacts.map((contact) => [contact.id, contact]))

  return stops.map((stop) => {
    const taxId = taxByStop.get(stop.id)
    const client = clients.find((item) => item.taxId === taxId)
    const clientNeedsNfeXml = client?.needsNfeXml ?? false
    const clientRecipients: TripStopNfeXmlRecipient[] = contacts
      .filter(
        (contact) => contact.taxId === taxId && contact.purpose === DELIVERY_CLIENT_NFE_XML_PURPOSE,
      )
      .map((contact) => ({
        addressMasked: maskEmailAddress(contact.address),
        contactId: contact.id,
        id: contact.id,
      }))
    const stopRecipients: TripStopNfeXmlRecipient[] = []
    for (const row of overrides.filter((item) => item.stopId === stop.id)) {
      const address = row.address ?? contactById.get(row.contactId ?? '')?.address
      /** Contato apagado do cadastro some da lista (a tabela não tem FK para ele). */
      if (address === undefined) continue
      stopRecipients.push({
        addressMasked: maskEmailAddress(address),
        contactId: row.contactId,
        id: row.id,
      })
    }
    return {
      clientName: client?.displayName ?? null,
      clientNeedsNfeXml,
      clientRecipients,
      effectiveRequired: stop.required ?? clientNeedsNfeXml,
      required: stop.required,
      stopId: stop.id,
      stopRecipients,
    }
  })
}
