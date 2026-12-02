/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T6: as portas do "enviar xml" do bot. As notas são as vivas da viagem atual do motorista dono do pedido (a
 * mesma `readCurrent` que o envio usa para o alcance, CA07); o estado e o envio são os casos de uso da 349
 * (`ReadNfeXmlDeliveryState`, `SendNfeXmlToClient`), em nome da conta do motorista, canal `whatsapp`. Recusa de
 * negócio vira o código da frase do bot; o resto vai a log só com empresa e nome do erro.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import type {
  ReadNfeXmlDeliveryState,
  SendNfeXmlToClient,
} from '../../nfe-xml-delivery/application/nfe-xml-delivery.port.js'
import { ApiError } from '../../shared/api.error.js'
import type { ApiLogger } from '../../shared/api.types.js'
import type {
  GroupNfeXmlPorts,
  GroupNfeXmlRefusal,
} from '../application/whatsapp-group-nfe-xml.service.js'
import { findDriverUserId } from './whatsapp-group-occurrence.adapter.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const REFUSAL_BY_CODE: Readonly<Record<string, GroupNfeXmlRefusal>> = {
  NFE_XML_DAILY_LIMIT_REACHED: 'daily_limit',
  NFE_XML_DOCUMENT_NOT_AUTHORIZED: 'not_authorized',
  NFE_XML_DOCUMENT_NOT_FOUND: 'not_found',
}

export function createGroupNfeXmlPorts(dependencies: {
  readonly clock?: () => Date
  readonly database: Database
  readonly findCurrentTripId: (input: {
    readonly companyId: string
    readonly driverId: string
  }) => Promise<null | string>
  readonly logger: ApiLogger
  readonly readState: ReadNfeXmlDeliveryState
  readonly send: SendNfeXmlToClient
}): GroupNfeXmlPorts {
  const { database, logger } = dependencies
  return {
    ...(dependencies.clock === undefined ? {} : { clock: dependencies.clock }),

    async listDocuments({ companyId, driverId }) {
      const tripId = await dependencies.findCurrentTripId({ companyId, driverId })
      if (tripId === null) return []
      const rows = (await database.execute(sql`
        select document.id::text as document_id,
               note.number as document_number,
               coalesce(stop.completed_at is null
                        and (stop.arrived_at is not null or stop.en_route_since is not null), false)
                 as at_current_stop
          from trip_documents document
          join nfe_documents note
            on note.company_id = document.company_id and note.id = document.nfe_document_id
          left join trip_stops stop
            on stop.company_id = document.company_id and stop.id = document.stop_id
         where document.company_id = ${companyId}::uuid
           and document.trip_id = ${tripId}::uuid
           and document.released_at is null
         order by stop.sequence nulls last, note.number`)) as unknown as readonly Record<
        string,
        unknown
      >[]
      return rows.flatMap((row) =>
        typeof row.document_id === 'string' && typeof row.document_number === 'string'
          ? [
              {
                atCurrentStop: row.at_current_stop === true,
                documentId: row.document_id,
                documentNumber: row.document_number,
              },
            ]
          : [],
      )
    },

    async readState({ companyId, documentId, driverId }) {
      try {
        return await dependencies.readState({
          companyId,
          driverId,
          target: { documentId, scope: 'driver_current_trip' },
        })
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
      }
    },

    async send(input) {
      const userId = await findDriverUserId(database, input)
      if (userId === null) return { kind: 'refused', refusal: 'failed' }
      try {
        const result = await dependencies.send({
          companyId: input.companyId,
          correlationId: crypto.randomUUID(),
          idempotencyKey: input.idempotencyKey,
          recipients: input.recipients,
          requester: { channel: 'whatsapp', driverId: input.driverId, kind: 'driver', userId },
          resend: input.resend,
          target: { documentId: input.documentId, scope: 'driver_current_trip' },
        })
        return { kind: 'sent', results: result.results }
      } catch (error) {
        const refusal = error instanceof ApiError ? REFUSAL_BY_CODE[error.code] : undefined
        if (refusal !== undefined) return { kind: 'refused', refusal }
        logger.warn('whatsapp_group_request.nfe_xml_send_failed', {
          companyId: input.companyId,
          errorCode: error instanceof ApiError ? error.code : undefined,
          errorName: error instanceof Error ? error.name : typeof error,
        })
        return { kind: 'refused', refusal: 'failed' }
      }
    },
  }
}
