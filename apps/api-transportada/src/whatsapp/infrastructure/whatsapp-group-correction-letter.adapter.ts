/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 350 D5/D6: as portas da "Carta de correção" do bot. As notas são as vivas da viagem atual do motorista dono do
 * pedido; a carta vigente (maior sequência, D1) e os arquivos vêm do mesmo caso de uso das rotas do app. Log só com ids.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import type { ApiLogger } from '../../shared/api.types.js'
import type { ReadCorrectionLetterUseCase } from '../../nfe-correction-letters/application/read-correction-letter.use-case.js'
import type { CorrectionLetterBadge } from '../../nfe-correction-letters/domain/nfe-correction-letter.types.js'
import type { GroupCorrectionLetterPorts } from '../application/whatsapp-group-correction-letter.service.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

export function createGroupCorrectionLetterPorts(dependencies: {
  readonly clock?: () => Date
  readonly database: Database
  readonly findCurrentTripId: (input: {
    readonly companyId: string
    readonly driverId: string
  }) => Promise<null | string>
  readonly loadBadges: (input: {
    readonly accessKeys: readonly string[]
    readonly companyId: string
  }) => Promise<ReadonlyMap<string, CorrectionLetterBadge>>
  readonly logger: ApiLogger
  readonly readLetter: ReadCorrectionLetterUseCase
  readonly sendDocument: (input: {
    readonly bytes: Uint8Array
    readonly caption: string
    readonly companyId: string
    readonly fileName: string
    readonly mimeType: string
    readonly number: string
  }) => Promise<unknown>
}): GroupCorrectionLetterPorts {
  const { database, logger } = dependencies
  return {
    ...(dependencies.clock === undefined ? {} : { clock: dependencies.clock }),

    async listDocuments({ companyId, driverId }) {
      const tripId = await dependencies.findCurrentTripId({ companyId, driverId })
      if (tripId === null) return []
      const rows = (await database.execute(sql`
        select document.id::text as document_id,
               note.access_key as access_key,
               note.number as document_number,
               note.series as series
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
      const notes = rows.flatMap((row) =>
        typeof row.document_id === 'string' &&
        typeof row.access_key === 'string' &&
        typeof row.document_number === 'string' &&
        typeof row.series === 'string'
          ? [
              {
                accessKey: row.access_key,
                documentId: row.document_id,
                documentNumber: row.document_number,
                series: row.series,
              },
            ]
          : [],
      )
      const badges = await dependencies.loadBadges({
        accessKeys: notes.map((note) => note.accessKey),
        companyId,
      })
      return notes.flatMap(({ accessKey, ...note }) => {
        const badge = badges.get(accessKey)
        return badge === undefined ? [] : [{ ...note, sequence: badge.sequence }]
      })
    },

    async readFiles({ companyId, documentId, driverId }) {
      try {
        const query = { companyId, documentId, driverId }
        const [pdf, xml] = await Promise.all([
          dependencies.readLetter.readPdf(query),
          dependencies.readLetter.readXml(query),
        ])
        return { pdf, xml }
      } catch (error) {
        logger.warn('whatsapp_group_request.correction_letter_unreadable', {
          companyId,
          documentId,
          errorName: error instanceof Error ? error.name : typeof error,
        })
        return null
      }
    },

    async sendDocument({ groupJid, ...input }) {
      try {
        await dependencies.sendDocument({ ...input, number: groupJid })
        return true
      } catch (error) {
        logger.warn('whatsapp_group_request.correction_letter_send_failed', {
          companyId: input.companyId,
          failure: (error as { failure?: unknown }).failure,
          errorName: error instanceof Error ? error.name : typeof error,
        })
        return false
      }
    },
  }
}
