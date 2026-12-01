/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 281 T6 (RF4, D6): o webhook do Evolution — apontá-lo para a API e receber o que ele entrega.
 *
 * O Evolution **não assina o corpo**: o que ele faz é repetir, em toda entrega, os cabeçalhos com que
 * o webhook da instância foi criado. A prova de origem é então um segredo por empresa, gerado aqui,
 * selado no banco e comparado em tempo constante (`verifyEvolutionWebhookSecret` do SDK). A URL leva
 * só o `webhookId` opaco, que acha a empresa; sem o segredo certo a resposta é 401, igual para id que
 * não existe, envelope que não abre e segredo errado.
 *
 * Anti-replay: sem carimbo de tempo assinado, a repetição é neutralizada pelo efeito — mensagem grava
 * uma vez só pelo id do provedor (`unique` no canal), status só avança, e conexão é o último estado.
 * Uma entrega capturada e reenviada não cria nada que a primeira não tenha criado.
 *
 * ⚠️ Nada de número, texto, segredo ou URL em log: só empresa, contagens e motivo.
 */
import {
  evolutionWebhookInstance,
  parseEvolutionWebhook,
  verifyEvolutionWebhookSecret,
} from '@adatechnology/evolution-whatsapp-provider'

import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type { ContractorWhatsAppQueries } from '../../contractor-portal/application/contractor-whatsapp-query.service.js'
import type { EvolutionConversationInbound } from '../../occurrence-conversation/application/evolution-conversation-inbound.service.js'
import {
  isDirectExpenseIntent,
  isDriverFinanceIntent,
} from '../domain/direct-expense-intent.policy.js'
import { API_PUBLIC_WHATSAPP_EVOLUTION_WEBHOOK_PATH } from '../../shared/api.constant.js'
import type { ApiLogger } from '../../shared/api.types.js'
import {
  WhatsAppEvolutionDisabledError,
  WhatsAppEvolutionNotConfiguredError,
  WhatsAppEvolutionUnreachableError,
  WhatsAppEvolutionWebhookUrlMissingError,
} from '../domain/whatsapp-evolution.error.js'
import type { LazyEvolutionConnection } from './evolution-group-identity.service.js'
import type { WhatsAppChatTakeoverGuard } from '../../whatsapp-inbox/application/whatsapp-chat-takeover-guard.service.js'
import { directWhatsAppChatJid } from '../../whatsapp-inbox/domain/whatsapp-chat-jid.policy.js'
import {
  describeHeldMessage,
  type EvolutionGroupInbound,
  type EvolutionGroupInboundOutcome,
  type EvolutionMessageEvent,
  readGroupAudio,
  readGroupQuotedParticipants,
  readGroupMedia,
  readGroupSenderLids,
} from './evolution-group-inbound.service.js'
import type { EvolutionConnectionRequest } from './whatsapp-evolution.port.js'
import {
  readWhatsAppXmlDocuments,
  type WhatsAppXmlDocument,
} from '../../nfe-xml-receipts/application/read-whatsapp-xml-documents.js'
import type { WhatsAppXmlInbound } from '../../nfe-xml-receipts/application/receive-whatsapp-xml-document.service.js'
import type { WhatsAppEvolutionSecretService } from './whatsapp-evolution-secret.service.js'
import type {
  WhatsAppEvolutionWebhookGatewayPort,
  WhatsAppEvolutionWebhookRegistration,
  WhatsAppEvolutionWebhookRepositoryPort,
} from './whatsapp-evolution-webhook.port.js'
import type { WhatsAppEvolutionWebhookSecretService } from './whatsapp-evolution-webhook-secret.service.js'
import type { TripDispatchApproval } from './whatsapp-trip-dispatch-approval.service.js'

/** O cabeçalho que o Evolution repete em toda entrega; o valor é o segredo da empresa. */
export const EVOLUTION_WEBHOOK_TOKEN_HEADER = 'x-transportada-webhook-token'

const WEBHOOK_REGISTERED_ACTION = 'whatsapp-evolution.webhook.registered'
/** Segredo é base64url de 32 bytes (43 caracteres); qualquer coisa muito maior nem chega ao banco. */
const MAX_TOKEN_LENGTH = 256
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu

export const WHATSAPP_EVOLUTION_WEBHOOK_LOG = {
  disabled: 'whatsapp_evolution.webhook.disabled',
  instanceMismatch: 'whatsapp_evolution.webhook.instance_mismatch',
  received: 'whatsapp_evolution.webhook.received',
  registerFailed: 'whatsapp_evolution.webhook.register_failed',
  rejected: 'whatsapp_evolution.webhook.rejected',
} as const

export type WhatsAppEvolutionWebhookReceipt = {
  readonly outcome: 'accepted' | 'ignored' | 'unauthorized'
}

export type WhatsAppEvolutionWebhookUseCase = {
  /** Chamado pelo fluxo do QR: aponta o webhook uma vez, sem trocar segredo; falha não derruba o QR. */
  ensureRegistered(input: {
    readonly actorUserId: string
    readonly companyId: string
    readonly correlationId: string
  }): Promise<void>
  receive(input: {
    readonly correlationId: string
    readonly rawBody: string
    readonly token: null | string
    readonly webhookId: string
  }): Promise<WhatsAppEvolutionWebhookReceipt>
  /** A rota do dono: aponta de novo e troca o segredo (`rotate`), por exemplo depois de um vazamento. */
  register(input: {
    readonly context: CompanyContext
    readonly correlationId: string
  }): Promise<{ readonly registeredAt: string }>
}

/** O que o desvio do 1:1 precisa do assistente de contas; a montagem (despachante, canal) é da composição. */
export type WhatsAppDirectAssistantPort = {
  forCompany(companyId: string): {
    handle(input: {
      readonly phone: string
      readonly providerMessageId: string
      readonly text: string
    }): Promise<'handled' | 'released'>
    isActive(input: { readonly phone: string }): Promise<boolean>
    start(input: { readonly phone: string; readonly providerMessageId: string }): Promise<void>
  }
}

export function createWhatsAppEvolutionWebhookUseCase(dependencies: {
  /** `API_PUBLIC_URL`; ausente, receber continua funcionando, mas apontar o webhook é recusado. */
  readonly apiPublicUrl: string | undefined
  readonly apiKeySecrets: Pick<WhatsAppEvolutionSecretService, 'decrypt'>
  /**
   * Spec 319 T3 (RF2): o privado do motorista assumido por um atendente só grava a mensagem; o bot não responde nem
   * avança o pedido. O grupo tem a mesma guarda dentro do `groupInbound`. Ausente, tudo como antes.
   */
  readonly chatTakeover?: WhatsAppChatTakeoverGuard
  /**
   * Spec 348 T6: a contratante com telefone verificado pergunta da nota ("cadê a nota 48213?") no 1:1 e o bot
   * responde só com o que o portal mostraria. Só conversa direta (D9). O que não é pergunta de entrega, ou vem de quem
   * não é contratante verificada, segue para a conversa/caixa como antes. Ausente, o desvio não existe.
   */
  readonly contractorQueries?: ContractorWhatsAppQueries
  /**
   * O assistente do escritório (contas) falando pelo número do Evolution. Quem tem `expenses.manage` e pede conta (ou
   * está no meio de uma) é atendido por ele; o resto do 1:1 segue o fluxo do motorista. Ausente, o desvio não existe.
   */
  readonly directAssistant?: WhatsAppDirectAssistantPort
  /**
   * O responsável do escritório responde "sim"/"não" ao pedido de despacho do bot no 1:1. Só quem tem um pedido aberto é
   * atendido; ausente, o desvio não existe.
   */
  readonly dispatchApproval?: Pick<TripDispatchApproval, 'answer'>
  readonly gateway: WhatsAppEvolutionWebhookGatewayPort
  /** Spec 292 T3: a mensagem de grupo (lista de permissão, marcação do bot, dono do pedido). */
  readonly groupInbound: EvolutionGroupInbound
  readonly inbound: EvolutionConversationInbound
  readonly logger: ApiLogger
  readonly repository: WhatsAppEvolutionWebhookRepositoryPort
  /** Spec 301: o `.xml`/`.zip` mandado ao bot (privado ou grupo qualquer, marcando o bot); ausente, é ignorado. */
  readonly xmlInbound?: WhatsAppXmlInbound
  readonly webhookSecrets: WhatsAppEvolutionWebhookSecretService
}): WhatsAppEvolutionWebhookUseCase {
  const { gateway, logger, repository, webhookSecrets } = dependencies

  async function point(input: {
    readonly actorUserId: string
    readonly companyId: string
    readonly correlationId: string
    readonly registration: WhatsAppEvolutionWebhookRegistration
    readonly rotate: boolean
  }): Promise<Date> {
    const { companyId, registration } = input
    if (dependencies.apiPublicUrl === undefined) throw new WhatsAppEvolutionWebhookUrlMissingError()
    const scope = { companyId, settingsId: registration.settingsId }

    let webhookToken: string
    if (input.rotate || registration.webhookEnvelope === null) {
      webhookToken = webhookSecrets.generate()
      await repository.storeSecret({
        ...scope,
        envelope: await webhookSecrets.encrypt({ ...scope, webhookToken }),
      })
    } else {
      ;({ webhookToken } = await webhookSecrets.decrypt({
        ...scope,
        envelope: registration.webhookEnvelope,
      }))
    }

    const { apiKey } = await dependencies.apiKeySecrets.decrypt({
      ...scope,
      envelope: registration.apiKeyEnvelope,
    })
    try {
      await gateway.setWebhook({
        apiKey,
        baseUrl: registration.baseUrl,
        headers: { [EVOLUTION_WEBHOOK_TOKEN_HEADER]: webhookToken },
        instanceName: registration.instanceName,
        url: webhookUrl(dependencies.apiPublicUrl, registration.webhookId),
      })
    } catch {
      throw new WhatsAppEvolutionUnreachableError()
    }

    return repository.markRegistered({
      audit: {
        action: WEBHOOK_REGISTERED_ACTION,
        actorUserId: input.actorUserId,
        correlationId: input.correlationId,
      },
      companyId,
      rotated: input.rotate || registration.webhookEnvelope === null,
      settingsId: registration.settingsId,
    })
  }

  return {
    async ensureRegistered({ actorUserId, companyId, correlationId }) {
      if (dependencies.apiPublicUrl === undefined) return
      try {
        const registration = await repository.findRegistration({ companyId })
        if (
          registration === null ||
          registration.status !== 'active' ||
          registration.registeredAt !== null
        ) {
          return
        }
        await point({ actorUserId, companyId, correlationId, registration, rotate: false })
      } catch (error) {
        logger.warn(WHATSAPP_EVOLUTION_WEBHOOK_LOG.registerFailed, {
          companyId,
          correlationId,
          errorName: error instanceof Error ? error.name : typeof error,
        })
      }
    },

    async receive({ correlationId, rawBody, token, webhookId }) {
      const unauthorized = (reason: string): WhatsAppEvolutionWebhookReceipt => {
        logger.warn(WHATSAPP_EVOLUTION_WEBHOOK_LOG.rejected, { correlationId, reason })
        return { outcome: 'unauthorized' }
      }
      // Rejeição barata primeiro: sem cabeçalho, ou com id que nem é uuid, não há consulta ao banco.
      if (token === null || token === '' || token.length > MAX_TOKEN_LENGTH) {
        return unauthorized('missing_token')
      }
      if (!UUID_PATTERN.test(webhookId)) return unauthorized('unknown_webhook')

      const target = await repository.findByWebhookId({ webhookId })
      if (target === null || target.webhookEnvelope === null) return unauthorized('unknown_webhook')

      let expected: string
      try {
        ;({ webhookToken: expected } = await webhookSecrets.decrypt({
          companyId: target.companyId,
          envelope: target.webhookEnvelope,
          settingsId: target.settingsId,
        }))
      } catch {
        // Envelope que não abre (chave do keyring trocada) é fail-closed, como segredo ausente.
        return unauthorized('secret_unavailable')
      }
      if (!verifyEvolutionWebhookSecret(token, expected)) return unauthorized('bad_token')

      // Daqui em diante a entrega é do Evolution desta empresa: só agora o corpo vira dado.
      const payload = parseJson(rawBody)
      const { companyId } = target
      if (evolutionWebhookInstance(payload) !== target.instanceName) {
        logger.warn(WHATSAPP_EVOLUTION_WEBHOOK_LOG.instanceMismatch, { companyId, correlationId })
        return { outcome: 'ignored' }
      }
      if (target.status !== 'active') {
        logger.info(WHATSAPP_EVOLUTION_WEBHOOK_LOG.disabled, { companyId, correlationId })
        await repository.recordDelivery({ companyId })
        return { outcome: 'ignored' }
      }

      const counts = {
        conversation: 0,
        direct: 0,
        group: 0,
        ignored: 0,
        // Spec 308 (risco da T1): conversa 1:1 que chegou só com `@lid`, sem número para reconhecer.
        lidOnly: 0,
        statuses: 0,
        // Spec 319 T3: mensagens de chat assumido por atendente (gravadas, sem resposta do bot).
        takenOver: 0,
        unassigned: 0,
        xml: 0,
      }
      const groupIgnored: Partial<
        Record<Exclude<EvolutionGroupInboundOutcome, 'admitted'>, number>
      > = {}
      let connectionState: 'close' | 'connecting' | 'open' | undefined
      let senderLids: ReadonlyMap<string, string> | undefined
      let groupMedia: ReturnType<typeof readGroupMedia> | undefined
      let groupAudio: ReturnType<typeof readGroupAudio> | undefined
      const connection = lazyConnection(async () => {
        const registration = await repository.findRegistration({ companyId })
        if (registration === null) throw new WhatsAppEvolutionNotConfiguredError()
        const { apiKey } = await dependencies.apiKeySecrets.decrypt({
          companyId,
          envelope: registration.apiKeyEnvelope,
          settingsId: registration.settingsId,
        })
        return {
          apiKey,
          baseUrl: registration.baseUrl,
          instanceName: registration.instanceName,
        }
      })
      /**
       * Spec 348 T6: a pergunta de entrega da contratante verificada. A resposta que cita uma mensagem de conversa do
       * painel (ocorrência, boleto) é da conversa, nunca do bot. `true` quando o bot respondeu.
       */
      async function answerContractor(event: EvolutionMessageEvent): Promise<boolean> {
        const { contractorQueries, inbound } = dependencies
        if (contractorQueries === undefined || event.text === null) return false
        if (
          event.replyToExternalMessageId !== null &&
          (await inbound.quotesConversation?.({
            companyId,
            message: {
              from: event.from,
              providerMessageId: event.externalMessageId,
              replyToProviderMessageId: event.replyToExternalMessageId,
              text: event.text,
            },
          })) === true
        ) {
          return false
        }
        const outcome = await contractorQueries.answer({
          companyId,
          correlationId,
          phone: event.from,
          text: event.text,
        })
        if (outcome !== 'answered') return false
        // Só o desfecho e o formato, nunca o número nem o texto.
        logger.info('whatsapp_evolution.direct_message', {
          companyId,
          correlationId,
          hasText: true,
          isReply: event.replyToExternalMessageId !== null,
          outcome: 'contractor_query',
          providerMessageId: event.externalMessageId,
        })
        counts.direct += 1
        return true
      }
      /**
       * Spec 308 D2: o chat direto de um motorista ativo (pelo telefone) vai ao fluxo do grupo como "grupo de
       * um só", menos a resposta que cita uma mensagem de conversa do painel (D2.2). `null` quando não é
       * motorista ou cita o painel: segue para `receiveMessage`, como antes.
       */
      async function routeDirect(event: EvolutionMessageEvent): Promise<null | string> {
        const { groupInbound, inbound } = dependencies
        if (
          !event.fromMe &&
          event.chat === 'user' &&
          event.text !== null &&
          dependencies.dispatchApproval !== undefined &&
          (await dependencies.dispatchApproval.answer({
            companyId,
            phone: event.from,
            text: event.text,
          }))
        ) {
          counts.direct += 1
          return 'dispatch_approval'
        }
        const driver =
          groupInbound.findDirectDriver === undefined
            ? null
            : await groupInbound.findDirectDriver({ companyId, phone: event.from })
        if (driver === null && (await answerContractor(event))) return 'contractor_query'
        if (
          groupInbound.findDirectDriver === undefined ||
          groupInbound.receiveDirect === undefined
        ) {
          return null
        }
        // Spec 308 D2.4: quem tem envio de XML liberado vê a opção no menu (e, sem ser motorista, é orientado).
        const canImportXml =
          (await groupInbound.findDirectImporter?.({ companyId, phone: event.from })) === true
        // Quem tem `expenses.manage` fala com o assistente de contas: o menu do motorista ganha "Lançar conta", a frase
        // que fala de conta abre o assistente e, com uma conta aberta, o texto solto ("1", um valor) é dele.
        let canLaunchExpenses = false
        const assistant = dependencies.directAssistant?.forCompany(companyId)
        if (assistant !== undefined && event.text !== null) {
          canLaunchExpenses =
            (await groupInbound.findDirectExpenseLauncher?.({ companyId, phone: event.from })) ===
            true
          if (canLaunchExpenses) {
            const wantsAccounts =
              driver === null
                ? isDirectExpenseIntent(event.text)
                : isDriverFinanceIntent(event.text)
            const active = await assistant.isActive({ phone: event.from })
            if (active || wantsAccounts) {
              const answered = active
                ? await assistant.handle({
                    phone: event.from,
                    providerMessageId: event.externalMessageId,
                    text: event.text,
                  })
                : await assistant
                    .start({ phone: event.from, providerMessageId: event.externalMessageId })
                    .then(() => 'handled' as const)
              if (answered === 'handled') {
                logger.info('whatsapp_evolution.direct_message', {
                  companyId,
                  correlationId,
                  hasText: true,
                  isReply: event.replyToExternalMessageId !== null,
                  outcome: 'assistant',
                  providerMessageId: event.externalMessageId,
                })
                counts.direct += 1
                return 'assistant'
              }
            }
          }
        }
        if (driver === null && (!canImportXml || event.text === null)) return null
        const message = {
          from: event.from,
          providerMessageId: event.externalMessageId,
          replyToProviderMessageId: event.replyToExternalMessageId,
          text: event.text,
        }
        if (
          event.replyToExternalMessageId !== null &&
          (await inbound.quotesConversation?.({ companyId, message })) === true
        ) {
          return null
        }
        let outcome: string
        // Spec 319 T3: antes do teto, para a mensagem do motorista assumido nunca se perder do histórico. Só o motorista
        // tem chat na caixa; quem só importa XML segue como antes.
        const chatJid = driver === null ? null : directWhatsAppChatJid(event.from)
        const describeInbound = () => {
          groupMedia ??= readGroupMedia(payload)
          groupAudio ??= readGroupAudio(payload)
          return describeHeldMessage({
            audio: groupAudio.get(event.externalMessageId) ?? null,
            author: 'driver',
            event,
            media: groupMedia.get(event.externalMessageId) ?? null,
            sender: event.from,
          })
        }
        const chatTakeover = chatJid === null ? undefined : dependencies.chatTakeover
        const taken =
          chatJid !== null &&
          chatTakeover !== undefined &&
          (await chatTakeover.holdIfTakenOver({ chatJid, companyId, message: describeInbound }))
        // Spec 319 T4: o bot atende, mas a conversa fica no histórico. Sem esperar: o trilho não depende disso.
        if (!taken && chatJid !== null && chatTakeover !== undefined) {
          void chatTakeover.observeInbound({ chatJid, companyId, message: describeInbound })
        }
        if (taken) {
          outcome = 'taken_over'
        } else if (inbound.consumeDirectLimit?.({ companyId, from: event.from }) === false) {
          outcome = 'rate_limited'
        } else if (driver === null) {
          outcome = groupInbound.receiveDirectImporter?.({ companyId, event }) ?? 'no_text'
        } else {
          groupMedia ??= readGroupMedia(payload)
          groupAudio ??= readGroupAudio(payload)
          outcome = await groupInbound.receiveDirect({
            audio: groupAudio.get(event.externalMessageId) ?? null,
            ...(canImportXml ? { canImportXml: true } : {}),
            ...(canLaunchExpenses ? { canLaunchExpenses: true } : {}),
            companyId,
            connection,
            driverId: driver.driverId,
            event,
            media: groupMedia.get(event.externalMessageId) ?? null,
          })
        }
        // Só o desfecho e o formato, nunca o número nem o texto.
        logger.info('whatsapp_evolution.direct_message', {
          companyId,
          correlationId,
          hasText: event.text !== null,
          isReply: event.replyToExternalMessageId !== null,
          outcome,
          providerMessageId: event.externalMessageId,
        })
        if (['admitted', 'audio', 'audio_answer', 'media'].includes(outcome)) counts.direct += 1
        else if (outcome === 'taken_over') counts.takenOver += 1
        else counts.ignored += 1
        return outcome
      }

      const xmlDocuments =
        dependencies.xmlInbound === undefined
          ? new Map<string, WhatsAppXmlDocument>()
          : readWhatsAppXmlDocuments(payload)
      for (const event of parseEvolutionWebhook(payload)) {
        const xmlDocument =
          event.type === 'message' ? xmlDocuments.get(event.externalMessageId) : undefined
        if (event.type === 'message' && xmlDocument !== undefined && dependencies.xmlInbound) {
          // Documento XML/zip é do recebimento de notas e não passa pelo fluxo do motorista nem da conversa.
          senderLids ??= readGroupSenderLids(payload)
          const outcome = await dependencies.xmlInbound.receive({
            companyId,
            connection,
            document: xmlDocument,
            event,
            senderLid: senderLids.get(event.externalMessageId) ?? null,
          })
          if (outcome === 'recorded' || outcome === 'rejected') counts.xml += 1
          else counts.ignored += 1
        } else if (event.type === 'connection') {
          connectionState = event.state
        } else if (event.type === 'status') {
          await dependencies.inbound.receiveStatus({
            companyId,
            providerMessageId: event.externalMessageId,
            status: event.status,
          })
          counts.statuses += 1
        } else if (
          event.type === 'message' &&
          !event.fromMe &&
          event.chat === 'user' &&
          (await routeDirect(event)) !== null
        ) {
          // Spec 308: o motorista no chat direto foi atendido pelo fluxo do grupo (ou parou no teto).
        } else if (event.type === 'message' && !event.fromMe && event.chat === 'user') {
          const outcome = await dependencies.inbound.receiveMessage({
            companyId,
            message: {
              from: event.from,
              providerMessageId: event.externalMessageId,
              replyToProviderMessageId: event.replyToExternalMessageId,
              text: event.text,
            },
          })
          if (outcome === 'conversation' || outcome === 'unassigned') counts[outcome] += 1
          else counts.ignored += 1
        } else if (event.type === 'message' && event.chat === 'group') {
          senderLids ??= readGroupSenderLids(payload)
          groupMedia ??= readGroupMedia(payload)
          groupAudio ??= readGroupAudio(payload)
          const outcome = await dependencies.groupInbound.receive({
            audio: groupAudio.get(event.externalMessageId) ?? null,
            companyId,
            connection,
            event,
            media: groupMedia.get(event.externalMessageId) ?? null,
            quotedParticipant:
              readGroupQuotedParticipants(payload).get(event.externalMessageId) ?? null,
            senderLid: senderLids.get(event.externalMessageId) ?? null,
          })
          // Por mensagem, para achar o porquê de um "3" marcado que não andou: só o desfecho e o formato,
          // nunca o número de quem escreveu nem o texto.
          logger.info('whatsapp_evolution.group_message', {
            companyId,
            correlationId,
            hasMention: event.mentionedJids.length > 0,
            hasText: event.text !== null,
            isReply: event.replyToExternalMessageId !== null,
            outcome,
            providerMessageId: event.externalMessageId,
          })
          if (outcome === 'admitted' || outcome === 'audio' || outcome === 'media')
            counts.group += 1
          else if (outcome === 'taken_over') counts.takenOver += 1
          else {
            counts.ignored += 1
            groupIgnored[outcome] = (groupIgnored[outcome] ?? 0) + 1
          }
        } else {
          // A própria mensagem enviada pelo celular, status ou evento que não lemos.
          counts.ignored += 1
          if (event.type === 'message' && !event.fromMe && event.chat === 'lid') counts.lidOnly += 1
        }
      }
      await repository.recordDelivery({
        companyId,
        ...(connectionState === undefined ? {} : { connectionState }),
      })

      logger.info(WHATSAPP_EVOLUTION_WEBHOOK_LOG.received, {
        companyId,
        correlationId,
        ...counts,
        ...(Object.keys(groupIgnored).length === 0 ? {} : { groupIgnored }),
      })
      return { outcome: 'accepted' }
    },

    async register({ context, correlationId }) {
      const registration = await repository.findRegistration({ companyId: context.companyId })
      if (registration === null) throw new WhatsAppEvolutionNotConfiguredError()
      if (registration.status !== 'active') throw new WhatsAppEvolutionDisabledError()

      const registeredAt = await point({
        actorUserId: context.userId,
        companyId: context.companyId,
        correlationId,
        registration,
        rotate: true,
      })
      return { registeredAt: registeredAt.toISOString() }
    },
  }
}

export function webhookUrl(apiPublicUrl: string, webhookId: string): string {
  return `${apiPublicUrl.replace(/\/+$/u, '')}${API_PUBLIC_WHATSAPP_EVOLUTION_WEBHOOK_PATH.replace(':webhookId', webhookId)}`
}

/** Abre a chave da instância uma vez por entrega, só se alguma mensagem de grupo precisar do Evolution. */
function lazyConnection(open: () => Promise<EvolutionConnectionRequest>): LazyEvolutionConnection {
  let pending: Promise<EvolutionConnectionRequest> | undefined
  return () => {
    pending ??= open()
    return pending
  }
}

/** Corpo que não é JSON vira `undefined`, e o leitor do SDK o devolve como evento ignorado. */
function parseJson(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody) as unknown
  } catch {
    return undefined
  }
}
