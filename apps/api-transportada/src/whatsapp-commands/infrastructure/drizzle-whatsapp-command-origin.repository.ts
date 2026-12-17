/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.2: a origem do documento, uma consulta só e sempre por `company_id` (do contexto): o diário
 * (`whatsapp_command_documents`) leva ao pedido e o cadastro do grupo dá o nome pelo jid da mesma empresa.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, desc, eq } from 'drizzle-orm'

import {
  officeWhatsappGroups,
  whatsAppCommandDocuments,
  whatsAppCommandRequests,
} from '../../database/database.schema.js'
import type { WhatsAppCommandOriginRepositoryPort } from '../application/whatsapp-command-origin.use-case.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

export function createDrizzleWhatsAppCommandOriginRepository(
  db: Database,
): WhatsAppCommandOriginRepositoryPort {
  return {
    async findLatest({ companyId, documentId, documentKind }) {
      const [row] = await db
        .select({
          channel: whatsAppCommandRequests.channel,
          groupName: officeWhatsappGroups.groupName,
          requestedAt: whatsAppCommandRequests.createdAt,
          requesterPhone: whatsAppCommandRequests.requesterPhone,
        })
        .from(whatsAppCommandDocuments)
        .innerJoin(
          whatsAppCommandRequests,
          and(
            eq(whatsAppCommandRequests.companyId, whatsAppCommandDocuments.companyId),
            eq(whatsAppCommandRequests.id, whatsAppCommandDocuments.requestId),
          ),
        )
        .leftJoin(
          officeWhatsappGroups,
          and(
            eq(officeWhatsappGroups.companyId, whatsAppCommandRequests.companyId),
            eq(officeWhatsappGroups.groupJid, whatsAppCommandRequests.groupJid),
          ),
        )
        .where(
          and(
            eq(whatsAppCommandDocuments.companyId, companyId),
            eq(whatsAppCommandDocuments.documentKind, documentKind),
            eq(whatsAppCommandDocuments.documentId, documentId),
          ),
        )
        .orderBy(desc(whatsAppCommandRequests.createdAt))
        .limit(1)
      return row ?? null
    },
  }
}
