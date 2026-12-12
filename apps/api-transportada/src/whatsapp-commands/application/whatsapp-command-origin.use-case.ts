/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.2: de onde veio o lote de CT-e ou a fatura. Só o pedido feito no grupo do escritório tem origem; pedido do
 * número da Meta (144), documento criado no painel e documento de outra empresa não têm, e a rota responde 404.
 */
import type {
  WhatsAppCommandChannel,
  WhatsAppCommandDocumentKind,
} from '../../database/whatsapp-command.schema.js'

export type WhatsAppCommandOriginKind = Extract<
  WhatsAppCommandDocumentKind,
  'billing_invoice' | 'cte_batch'
>

export type WhatsAppCommandOriginLookup = Readonly<{
  companyId: string
  documentId: string
  documentKind: WhatsAppCommandOriginKind
}>

export type WhatsAppCommandOriginRepositoryPort = Readonly<{
  /**
   * O pedido mais recente (`created_at`) que traz o documento no diário. Um documento nasce de um pedido só; a escolha
   * pelo mais recente é a defesa para o dia em que um reenvio gravar a mesma linha duas vezes: vale a última palavra.
   * `groupName` é o do cadastro da empresa pelo jid, ou `null` quando o cadastro foi removido.
   */
  findLatest(input: WhatsAppCommandOriginLookup): Promise<{
    channel: WhatsAppCommandChannel
    groupName: string | null
    requestedAt: Date
    requesterPhone: string | null
  } | null>
}>

export type WhatsAppCommandOrigin = Readonly<{
  channel: 'evolution_group'
  groupName: string
  requestedAt: string
  /** Dado pessoal: só nesta resposta, nunca em log nem em auditoria. */
  requesterPhone: string
}>

export type ReadWhatsAppCommandOrigin = (
  input: WhatsAppCommandOriginLookup,
) => Promise<WhatsAppCommandOrigin | null>

/** O cadastro do grupo pode ter sido removido depois do pedido; o jid nunca é o fallback. */
export const FALLBACK_GROUP_NAME = 'grupo do WhatsApp'

export function createReadWhatsAppCommandOriginUseCase(
  dependencies: Readonly<{ repository: WhatsAppCommandOriginRepositoryPort }>,
): ReadWhatsAppCommandOrigin {
  return async (input) => {
    const row = await dependencies.repository.findLatest(input)
    if (row === null || row.channel !== 'evolution_group' || row.requesterPhone === null) {
      return null
    }
    const groupName = row.groupName?.trim()
    return {
      channel: 'evolution_group',
      groupName: groupName === undefined || groupName === '' ? FALLBACK_GROUP_NAME : groupName,
      requestedAt: row.requestedAt.toISOString(),
      requesterPhone: row.requesterPhone,
    }
  }
}
