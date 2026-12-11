/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T2.3: a auditoria `office_whatsapp_group.*` na tabela de auditoria do projeto. Só ator, empresa, linha e
 * ação; nenhum telefone nem grupo entra aqui.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import { auditLogs } from '../../database/database.schema.js'
import type { OfficeWhatsappGroupAuditEvent } from '../application/office-whatsapp-group.use-case.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const ENTITY_TYPE = 'office_whatsapp_group'

export function createDrizzleOfficeWhatsappGroupAudit(database: Database): {
  readonly record: (event: OfficeWhatsappGroupAuditEvent) => Promise<void>
} {
  return {
    async record(event) {
      await database.insert(auditLogs).values({
        action: event.action,
        actorUserId: event.actorUserId,
        companyId: event.companyId,
        correlationId: event.correlationId,
        entityId: event.entityId,
        entityType: ENTITY_TYPE,
        permission: 'settings.manage',
        targetId: event.entityId,
        targetType: ENTITY_TYPE,
      })
    },
  }
}
