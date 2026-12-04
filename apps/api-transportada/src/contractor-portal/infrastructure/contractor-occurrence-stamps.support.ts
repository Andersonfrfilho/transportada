/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T6.7b: os dois carimbos de etapa que vêm de outras tabelas, num lugar só — o agregado do relatório e o
 * detalhe da ocorrência medem a mesma coisa. Primeira resposta = primeira mensagem de saída não automática da conversa
 * com a contratante (a do motorista é interna); resolvida = primeiro `resolved` por `seq`, nunca `created_at`.
 */
import { sql } from 'drizzle-orm'

import {
  occurrenceConversationMessages,
  occurrenceConversations,
  tripOccurrenceResolutionEvents,
} from '../../database/occurrence-conversation.schema.js'
import { tripDocumentOccurrences } from '../../database/trip.schema.js'

const CONTRACTOR_PARTICIPANT = 'contractor'

export const FIRST_OFFICE_REPLY_AT = sql<Date | null>`(select min(m.created_at) from ${occurrenceConversationMessages} m inner join ${occurrenceConversations} c on c.company_id = m.company_id and c.id = m.conversation_id where c.company_id = ${tripDocumentOccurrences.companyId} and c.occurrence_kind = 'document' and c.occurrence_id = ${tripDocumentOccurrences.id} and c.participant = ${CONTRACTOR_PARTICIPANT} and m.direction = 'outbound' and m.automatic = false)`

export const FIRST_RESOLVED_AT = sql<Date | null>`(select r.created_at from ${tripOccurrenceResolutionEvents} r where r.company_id = ${tripDocumentOccurrences.companyId} and r.document_occurrence_id = ${tripDocumentOccurrences.id} and r.kind = 'resolved' order by r.seq asc limit 1)`

/** "Em aberto" do portal, nas três leituras (KPI, bloco por tipo e etapas): o último evento do andamento (spec 266) não é `resolved`. */
export const IS_OCCURRENCE_RESOLVED = sql<boolean>`coalesce((select r.kind from ${tripOccurrenceResolutionEvents} r where r.company_id = ${tripDocumentOccurrences.companyId} and r.document_occurrence_id = ${tripDocumentOccurrences.id} order by r.seq desc limit 1) = 'resolved', false)`

/** ISO em UTC direto do banco, para o carimbo sair como texto igual ao dos outros campos de data. */
export const FIRST_OFFICE_REPLY_ISO = sql<
  string | null
>`to_char(${FIRST_OFFICE_REPLY_AT} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`

export const FIRST_RESOLVED_ISO = sql<
  string | null
>`to_char(${FIRST_RESOLVED_AT} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
