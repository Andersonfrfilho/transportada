/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T6: o bot do WhatsApp responde à contratante, **só em conversa direta**, sobre as notas da conta dela.
 *
 * - **Quem é (D7):** o telefone tem de estar verificado e ligado a uma conta com vínculo ativo na empresa
 *   (`resolveWhatsAppActor`, o mesmo da equipe), com `deliveries.track` e vínculo de documento no portal. Sem isso o
 *   bot não diz nada sobre nota nenhuma: a mensagem segue o caminho de antes (conversa/caixa do escritório).
 * - **O quê (D8):** a mesma consulta do portal (`readContractorDeliveries`), limitada pelos vínculos da conta. Nota de
 *   outro documento responde igual a nota que não existe.
 * - **Nunca em grupo (D9):** este serviço só é chamado pelo 1:1 do webhook (`chat === 'user'`).
 * - **Texto (D10):** só modelo versionado (`entregas.*`); sem modelo, não responde.
 * - **Segurança (D11):** teto por telefone, trilha em `audit_logs` (quem perguntou, quais notas) e log só com empresa,
 *   tipo de pergunta e desfecho — nunca número de telefone, texto nem número de nota.
 */
import type { AuthenticatedContext, CompanyContext } from '../../identity/domain/tenant-context.js'
import type { RateLimiter } from '../../http/rate-limiter.service.js'
import type { ApiLogger } from '../../shared/api.types.js'
import type {
  ResolveWhatsAppActorParams,
  ResolveWhatsAppActorResult,
} from '../../whatsapp-commands/application/resolve-whatsapp-actor.use-case.js'
import { toWhatsAppPhoneKey } from '../../whatsapp-commands/domain/whatsapp-phone-key.policy.js'
import { ContractorNotBoundError } from '../domain/contractor-portal.error.js'
import {
  CONTRACTOR_WHATSAPP_LIST_LIMIT,
  CONTRACTOR_WHATSAPP_RATE_LIMIT,
  type ContractorWhatsAppQuery,
  findContractorDeliveriesByQuery,
  formatContractorDeliveryListLine,
  parseContractorWhatsAppQuery,
  selectContractorDeliveriesForToday,
  toContractorDeliveryReplyValues,
} from '../domain/contractor-whatsapp-query.policy.js'
import {
  CONTRACTOR_WHATSAPP_TEMPLATE_KEY,
  type ContractorWhatsAppTemplateKey,
  renderContractorWhatsAppTemplate,
} from '../domain/contractor-whatsapp-template.policy.js'
import type { ContractorDelivery } from './contractor-portal.types.js'

/** A permissão do portal que basta para consultar (D6): quem só acompanha a carga. */
const TRACK_PERMISSION = 'deliveries.track'

export const CONTRACTOR_WHATSAPP_QUERY_LOG = 'whatsapp_evolution.contractor_query'
export const CONTRACTOR_WHATSAPP_QUERY_AUDIT_ACTION = 'contractor.whatsapp.delivery-query'

export type ContractorWhatsAppQueryOutcome =
  /** Respondeu: a mensagem não vai à caixa do escritório. */
  | 'answered'
  /** Não é pergunta de entrega, não é contratante verificada, passou do teto ou falta modelo: segue como antes. */
  | 'not_handled'

export type ContractorWhatsAppQueryAudit = {
  readonly actorUserId: string
  readonly companyId: string
  readonly correlationId: string
  /** As notas que a resposta mostrou (ids internos, só na trilha). Vazio em "não encontrei" e no dia sem entrega. */
  readonly documentIds: readonly string[]
  readonly kind: ContractorWhatsAppQuery['kind']
  /** O número perguntado (é da própria contratante, não dado pessoal); `null` fora da pergunta por nota. */
  readonly requestedNumber: null | string
}

export type ContractorWhatsAppQueries = {
  answer(input: {
    readonly companyId: string
    readonly correlationId: string
    readonly phone: string
    readonly text: string
  }): Promise<ContractorWhatsAppQueryOutcome>
}

export type ContractorWhatsAppQueryDependencies = {
  readonly audit: { record(input: ContractorWhatsAppQueryAudit): Promise<void> }
  readonly clock: () => Date
  /** Versão ativa mais alta do modelo WhatsApp `pt-BR`; `null` sem versão. */
  readonly findTemplate: (input: {
    readonly companyId: string
    readonly key: ContractorWhatsAppTemplateKey
  }) => Promise<null | string>
  readonly logger: ApiLogger
  /** O endereço do portal da contratante; ausente, a linha do link some do modelo. */
  readonly portalUrl?: string | undefined
  readonly rateLimiter: Pick<RateLimiter, 'consume'>
  /** A mesma leitura do portal; lança `ContractorNotBoundError` para conta sem vínculo de documento. */
  readonly readDeliveries: (input: {
    readonly context: CompanyContext
  }) => Promise<readonly ContractorDelivery[]>
  readonly resolveActor: (params: ResolveWhatsAppActorParams) => Promise<ResolveWhatsAppActorResult>
  readonly send: (input: {
    readonly companyId: string
    readonly phone: string
    readonly text: string
  }) => Promise<void>
}

type Reply = {
  readonly documentIds: readonly string[]
  readonly key: ContractorWhatsAppTemplateKey
  readonly values: readonly Readonly<Record<string, string>>[]
}

export function createContractorWhatsAppQueries(
  deps: ContractorWhatsAppQueryDependencies,
): ContractorWhatsAppQueries {
  const linkPortal = deps.portalUrl?.trim() ?? ''

  function log(fields: {
    readonly companyId: string
    readonly correlationId: string
    readonly kind: ContractorWhatsAppQuery['kind']
    readonly reason: string
  }) {
    deps.logger.info(CONTRACTOR_WHATSAPP_QUERY_LOG, fields)
  }

  async function resolveContractor(input: {
    readonly companyId: string
    readonly phone: string
  }): Promise<AuthenticatedContext<CompanyContext> | string> {
    const resolved = await deps.resolveActor({
      companyId: input.companyId,
      fromPhone: input.phone,
      now: deps.clock(),
    })
    if (resolved.status === 'denied') return resolved.reason
    if (!resolved.context.scope.permissions.has(TRACK_PERMISSION)) return 'not_contractor'
    return resolved.context
  }

  function buildReply(
    query: ContractorWhatsAppQuery,
    deliveries: readonly ContractorDelivery[],
  ): Reply {
    if (query.kind === 'help') {
      return {
        documentIds: [],
        key: CONTRACTOR_WHATSAPP_TEMPLATE_KEY.help,
        values: [{ linkPortal }],
      }
    }
    if (query.kind === 'today') {
      const today = selectContractorDeliveriesForToday(deliveries, deps.clock())
      if (today.length === 0) {
        return {
          documentIds: [],
          key: CONTRACTOR_WHATSAPP_TEMPLATE_KEY.todayEmpty,
          values: [{ linkPortal }],
        }
      }
      const shown = today.slice(0, CONTRACTOR_WHATSAPP_LIST_LIMIT)
      const remaining = today.length - shown.length
      return {
        documentIds: shown.map((delivery) => delivery.documentId),
        key: CONTRACTOR_WHATSAPP_TEMPLATE_KEY.today,
        values: [
          {
            linkPortal,
            lista: shown.map(formatContractorDeliveryListLine).join('\n'),
            quantidade: String(today.length),
            restantes: remaining > 0 ? String(remaining) : '',
          },
        ],
      }
    }
    const found = findContractorDeliveriesByQuery(deliveries, query)
    if (found.length === 0) {
      const asked =
        query.kind === 'access_key'
          ? `…${query.accessKey.slice(-6)}`
          : query.series === null
            ? query.number
            : `${query.number}/${query.series}`
      return {
        documentIds: [],
        key: CONTRACTOR_WHATSAPP_TEMPLATE_KEY.noteNotFound,
        values: [{ linkPortal, numeroNota: asked }],
      }
    }
    return {
      documentIds: found.map((delivery) => delivery.documentId),
      key: CONTRACTOR_WHATSAPP_TEMPLATE_KEY.note,
      values: found.map((delivery) => ({
        ...toContractorDeliveryReplyValues(delivery),
        linkPortal,
      })),
    }
  }

  return {
    async answer({ companyId, correlationId, phone, text }) {
      const query = parseContractorWhatsAppQuery(text)
      if (query === null) return 'not_handled'
      const base = { companyId, correlationId, kind: query.kind }

      const contractor = await resolveContractor({ companyId, phone })
      if (typeof contractor === 'string') {
        log({ ...base, reason: contractor })
        return 'not_handled'
      }

      const limit = deps.rateLimiter.consume({
        key: `contractor-whatsapp-query:${companyId}:${toWhatsAppPhoneKey(phone)}`,
        policy: CONTRACTOR_WHATSAPP_RATE_LIMIT,
      })
      if (!limit.allowed) {
        log({ ...base, reason: 'rate_limited' })
        return 'not_handled'
      }

      let deliveries: readonly ContractorDelivery[]
      try {
        deliveries = await deps.readDeliveries({ context: contractor.scope })
      } catch (error) {
        if (error instanceof ContractorNotBoundError) {
          log({ ...base, reason: 'not_bound' })
          return 'not_handled'
        }
        throw error
      }

      const reply = buildReply(query, deliveries)
      const template = await deps.findTemplate({ companyId, key: reply.key })
      if (template === null || template.trim() === '') {
        log({ ...base, reason: 'template_missing' })
        return 'not_handled'
      }
      const body = reply.values
        .map((values) => renderContractorWhatsAppTemplate(template, values))
        .filter((rendered) => rendered !== '')
        .join('\n\n')
      if (body === '') {
        log({ ...base, reason: 'template_empty' })
        return 'not_handled'
      }

      try {
        await deps.send({ companyId, phone, text: body })
      } catch (error) {
        // Sem resposta, a pergunta não pode sumir: segue à caixa do escritório, que responde à mão.
        deps.logger.error(CONTRACTOR_WHATSAPP_QUERY_LOG, {
          ...base,
          errorName: error instanceof Error ? error.name : typeof error,
          reason: 'send_failed',
        })
        return 'not_handled'
      }
      try {
        await deps.audit.record({
          actorUserId: contractor.scope.userId,
          companyId,
          correlationId,
          documentIds: reply.documentIds,
          kind: query.kind,
          requestedNumber: query.kind === 'note' ? query.number : null,
        })
      } catch (error) {
        // A resposta já saiu; a falha da trilha fica no log (sem número nem texto) e não repete o envio.
        deps.logger.error(CONTRACTOR_WHATSAPP_QUERY_LOG, {
          ...base,
          errorName: error instanceof Error ? error.name : typeof error,
          reason: 'audit_failed',
        })
      }
      log({ ...base, reason: reply.documentIds.length === 0 ? 'answered_empty' : 'answered' })
      return 'answered'
    },
  }
}
