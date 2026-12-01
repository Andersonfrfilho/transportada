/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T6: o que o bot da contratante lê e grava além da consulta do portal — o modelo WhatsApp versionado
 * (`entregas.*`, D10) e a trilha da pergunta em `audit_logs` (D11).
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import { auditLogs } from '../../database/fiscal-operation.schema.js'
import {
  CONTRACTOR_WHATSAPP_QUERY_AUDIT_ACTION,
  type ContractorWhatsAppQueryAudit,
} from '../application/contractor-whatsapp-query.service.js'
import type { ContractorWhatsAppTemplateKey } from '../domain/contractor-whatsapp-template.policy.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const TEMPLATE_CHANNEL = 'whatsapp'
const TEMPLATE_LOCALE = 'pt-BR'
const AUDIT_ENTITY = 'whatsapp_contractor_query'
const AUDIT_PERMISSION = 'deliveries.track'

export function createContractorWhatsAppQueryRepository(database: Database) {
  return {
    /** A versão ativa mais alta da chave, com corpo; `null` sem nenhuma. */
    async findTemplate(input: {
      readonly companyId: string
      readonly key: ContractorWhatsAppTemplateKey
    }): Promise<null | string> {
      const rows = (await database.execute(sql`
        select body from notification.templates
        where company_id = ${input.companyId}::uuid
          and key = ${input.key}
          and channel = ${TEMPLATE_CHANNEL}
          and locale = ${TEMPLATE_LOCALE}
          and active
          and btrim(coalesce(body, '')) <> ''
        order by version desc
        limit 1
      `)) as unknown as readonly { readonly body: string }[]
      return rows[0]?.body ?? null
    },

    /** Quem perguntou (a conta do portal), o tipo da pergunta e as notas mostradas. Sem telefone nem texto. */
    async record(input: ContractorWhatsAppQueryAudit): Promise<void> {
      await database.insert(auditLogs).values({
        action: CONTRACTOR_WHATSAPP_QUERY_AUDIT_ACTION,
        actorUserId: input.actorUserId,
        companyId: input.companyId,
        correlationId: input.correlationId,
        entityId: input.actorUserId,
        entityType: AUDIT_ENTITY,
        metadata: {
          channel: 'whatsapp',
          documentIds: [...input.documentIds],
          kind: input.kind,
          requestedNumber: input.requestedNumber,
        },
        permission: AUDIT_PERMISSION,
        targetId: input.actorUserId,
        targetType: AUDIT_ENTITY,
      })
    },
  }
}
