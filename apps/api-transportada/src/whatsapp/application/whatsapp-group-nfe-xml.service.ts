/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T6 (D9, D13, RF6, CA04): **"enviar xml" pelo bot.** O motorista pede, no grupo da viagem ou no 1:1 (308 D1,
 * o 1:1 é o "grupo de um só"), o XML da NF-e ao cliente de entrega; o bot escolhe a nota, confirma os destinatários e
 * responde no mesmo chat só a quem pediu. O envio é sempre o `SendNfeXmlToClient` (D3), canal `whatsapp`, alcance da
 * viagem atual do motorista dono do pedido — a nota de outra viagem responde "não achei" (CA07).
 *
 * Passos (com o prefixo `xml.` no roteador do grupo):
 *
 * 1. `choose`: sem número, a parada atual com uma nota só usa ela; senão a lista numerada das notas.
 * 2. `confirm`: "Mando o XML da NF 17234 para a***@loja.com.br? 1 Sim · 2 Outro e-mail · 3 Cancelar". Sem e-mail
 *    nenhum (parada, cadastro, nota), pula direto para o 3.
 * 3. `address`: o e-mail digitado. Se o cliente já tem e-mail que iria sem escolha (D5) e o digitado é outro, vai ao 4;
 *    senão envia ao digitado.
 * 4. `merge` (D13): "1 Cadastrado e o novo · 2 Só o novo · 3 Só o cadastrado". Nada sai antes da resposta.
 *
 * Expiração: 10 minutos desde o pedido (spec 349, "casos extremos"). Resposta depois disso não envia nada.
 *
 * Endereço em claro só no estado do pedido (o mesmo onde já fica o texto da conversa) e no POST do envio; o que o bot
 * escreve é sempre a forma mascarada (`maskEmailAddress`).
 */
import { parseContractorReplyEmailAddress } from '../../occurrence-conversation/domain/contractor-reply-email-address.policy.js'
import { maskEmailAddress } from '../../shared/email-address-mask.policy.js'
import {
  NFE_XML_DELIVERY_MAX_RECIPIENTS,
  NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY,
  type NfeXmlDeliveryReason,
} from '../../shared/nfe-xml-delivery.constant.js'
import type {
  NfeXmlDeliveryRecipientOption,
  NfeXmlDeliveryRecipientResult,
  NfeXmlDeliveryState,
  NfeXmlRecipientRequest,
} from '../../nfe-xml-delivery/application/nfe-xml-delivery.port.js'
import { normalizeDriverCommandText } from '../../whatsapp-commands/domain/whatsapp-driver-command.policy.js'
import {
  formatOptions,
  formatReplyHint,
  NOTHING_RECORDED_TEXT,
  STOP_LIST_VISIBLE_LIMIT,
} from '../../whatsapp-commands/domain/whatsapp-message-format.policy.js'
import type { GroupFlowOutcome, GroupFlowTurn } from './whatsapp-group-request.port.js'

export const GROUP_NFE_XML_STEP = {
  address: 'address',
  choose: 'choose',
  confirm: 'confirm',
  merge: 'merge',
} as const

/** Spec 349 "casos extremos": o bot sem confirmação em 10 minutos não envia nada. */
export const GROUP_NFE_XML_EXPIRY_MS = 10 * 60 * 1000

/** Uma nota viva da viagem atual do motorista. `atCurrentStop`: a parada em que ele chegou (ou a caminho). */
export type GroupNfeXmlDocument = {
  readonly atCurrentStop: boolean
  readonly documentId: string
  readonly documentNumber: string
}

/** Recusa do envio inteiro (antes de qualquer destinatário): a frase de cada uma está em `GROUP_NFE_XML_TEXT`. */
export type GroupNfeXmlRefusal = 'daily_limit' | 'failed' | 'not_authorized' | 'not_found'

export type GroupNfeXmlSendResult =
  | { readonly kind: 'refused'; readonly refusal: GroupNfeXmlRefusal }
  | { readonly kind: 'sent'; readonly results: readonly NfeXmlDeliveryRecipientResult[] }

export type GroupNfeXmlPorts = {
  readonly clock?: () => Date
  /** As notas vivas da viagem atual do motorista (a mesma que o envio alcança). */
  listDocuments(input: {
    readonly companyId: string
    readonly driverId: string
  }): Promise<readonly GroupNfeXmlDocument[]>
  /** O estado do envio da nota (`ReadNfeXmlDeliveryState`); `null` quando a nota não está ao alcance do motorista. */
  readState(input: {
    readonly companyId: string
    readonly documentId: string
    readonly driverId: string
  }): Promise<NfeXmlDeliveryState | null>
  send(input: {
    readonly companyId: string
    readonly documentId: string
    readonly driverId: string
    /** Por pedido do bot: a mesma mensagem reentregue não envia duas vezes. */
    readonly idempotencyKey: string
    readonly recipients: readonly NfeXmlRecipientRequest[]
    readonly resend: boolean
  }): Promise<GroupNfeXmlSendResult>
}

/** Um destinatário guardado no pedido: a máscara para a frase e a referência que o envio aceita de volta. */
type StoredRecipient = { readonly addressMasked: string; readonly request: NfeXmlRecipientRequest }

type NfeXmlState = {
  readonly askedAt: string
  readonly documentId?: string
  readonly documentNumber?: string
  /** As notas da lista numerada (passo `choose`). */
  readonly documents?: readonly { readonly documentId: string; readonly documentNumber: string }[]
  /** Os destinatários que iriam sem escolha (D5): os "cadastrados" da pergunta de D13. */
  readonly recipients?: readonly StoredRecipient[]
  readonly resend: boolean
  /** O e-mail digitado, esperando a resposta de D13. */
  readonly typed?: string
}

const OPTIONS_CONFIRM = formatOptions([
  { action: 'Sim, enviar', icon: '✅' },
  { action: 'Outro e-mail', icon: '✉️' },
  { action: 'Cancelar', icon: '✖️' },
])

const OPTIONS_MERGE = formatOptions([
  { action: 'Cadastrado e o novo', icon: '👥' },
  { action: 'Só o novo', icon: '✉️' },
  { action: 'Só o cadastrado', icon: '📇' },
])

const REPLY_WITH_NUMBER = formatReplyHint('Responda com o número.')

const listOf = (addresses: readonly string[]) =>
  addresses.length === 1
    ? (addresses[0] ?? '')
    : `${addresses.slice(0, -1).join(', ')} e ${addresses.at(-1) ?? ''}`

const brasiliaTime = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
})

/** Hora de Brasília (`14:32`) de um instante ISO. */
export function formatNfeXmlTime(iso: string): string {
  return brasiliaTime.format(new Date(iso))
}

/**
 * A frase do bot para cada motivo do "não enviado" (contrato de paridade da 349: cada canal tem a sua para cada código
 * de `NFE_XML_DELIVERY_REASONS`; o teste confere que nenhum fica sem frase).
 */
export const GROUP_NFE_XML_REASON_TEXT: Readonly<Record<NfeXmlDeliveryReason, string>> = {
  attachment_too_large: 'o XML é grande demais para ir por e-mail',
  bounced: 'o e-mail voltou',
  document_not_authorized: 'a nota está cancelada ou denegada na SEFAZ',
  mail_not_ready: 'o e-mail da transportadora ainda não está configurado',
  no_recipient: 'não há e-mail para o XML',
  recipient_not_allowed: 'este e-mail não está liberado para envio neste ambiente',
  send_failed: 'o envio falhou',
  xml_unavailable: 'não achei o XML guardado da nota; o escritório foi avisado',
}

export const GROUP_NFE_XML_TEXT = {
  askAddress: (documentNumber: string) =>
    [
      `✉️ *Para qual e-mail mando o XML da NF \`${documentNumber}\`?*`,
      formatReplyHint('Escreva o e-mail, ou *cancelar*.'),
    ].join('\n'),
  askDocument: (documents: readonly { readonly documentNumber: string }[]) =>
    [
      '📄 *De qual nota é o XML?*',
      formatOptions(
        documents.map((document) => ({
          action: `NF \`${document.documentNumber}\``,
          icon: '🧾',
        })),
      ),
      '',
      REPLY_WITH_NUMBER,
    ].join('\n'),
  askDocumentNumber: [
    '📄 *De qual nota é o XML?*',
    formatReplyHint('Escreva *enviar xml* com o número da nota.'),
  ].join('\n'),
  cancelled: NOTHING_RECORDED_TEXT,
  confirm: (documentNumber: string, addresses: readonly string[]) =>
    [
      `📄 *Mando o XML da NF \`${documentNumber}\` para ${listOf(addresses)}?*`,
      OPTIONS_CONFIRM,
      '',
      REPLY_WITH_NUMBER,
    ].join('\n'),
  dailyLimit: (documentNumber: string) =>
    [
      `⏳ *A NF \`${documentNumber}\` já teve ${String(NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY)} envios do XML hoje.*`,
      'Amanhã pode mandar de novo, ou fale com o escritório.',
    ].join('\n'),
  expired: [
    '⌛ *O pedido do XML expirou.* Nada foi enviado.',
    formatReplyHint('Para mandar, peça de novo: *enviar xml* com o número da nota.'),
  ].join('\n'),
  failed: (documentNumber: string) =>
    [
      `⚠️ *Não consegui enviar o XML da NF \`${documentNumber}\` agora.*`,
      'Tente daqui a pouco, pelo aplicativo, ou fale com o escritório.',
    ].join('\n'),
  invalidAddress: 'esse e-mail não parece válido. Escreva só o e-mail, como nome@empresa.com.br',
  merge: (registered: readonly string[], typed: string) =>
    [
      `📇 *O cliente já tem ${listOf(registered)} cadastrado.*`,
      `O XML vai também para o cadastrado, além de ${typed}?`,
      OPTIONS_MERGE,
      '',
      REPLY_WITH_NUMBER,
    ].join('\n'),
  noDocuments: '🔎 *Não achei nota na sua viagem atual.*',
  notAuthorized: (documentNumber: string) =>
    [
      `⛔ *A NF \`${documentNumber}\` está cancelada ou denegada na SEFAZ.*`,
      'Não mando o XML dela. Fale com o escritório.',
    ].join('\n'),
  notFound: (documentNumber: null | string) =>
    documentNumber === null
      ? '🔎 *Não achei essa nota na sua viagem atual.*'
      : `🔎 *Não achei a NF \`${documentNumber}\` na sua viagem atual.*`,
  /** A resposta do envio: uma linha por destinatário, no padrão de uma mensagem por turno (300). */
  result: (documentNumber: string, results: readonly NfeXmlDeliveryRecipientResult[]) => {
    const queued = results.filter((result) => result.outcome === 'queued')
    const already = results.filter((result) => result.outcome === 'already_sent')
    const skipped = results.filter((result) => result.outcome === 'skipped')
    const lines: string[] = []
    if (queued.length > 0) {
      lines.push(
        `📨 *Enviei o XML da NF \`${documentNumber}\` para ${listOf(queued.map((result) => result.addressMasked))}.*`,
      )
    } else if (skipped.length === 0) {
      lines.push(`📨 *O XML da NF \`${documentNumber}\` já tinha sido enviado.*`)
    } else {
      lines.push(`⚠️ *Não enviei o XML da NF \`${documentNumber}\`.*`)
    }
    for (const result of already) {
      lines.push(
        `↩️ ${result.addressMasked} já recebeu às ${formatNfeXmlTime(result.requestedAt)}.`,
      )
    }
    for (const result of skipped) {
      const who = result.addressMasked === '' ? '' : `${result.addressMasked}: `
      lines.push(`⚠️ ${who}${GROUP_NFE_XML_REASON_TEXT[result.reason ?? 'send_failed']}.`)
    }
    if (already.length > 0 && queued.length === 0) {
      lines.push(
        formatReplyHint(`Para mandar de novo, escreva *enviar xml de novo ${documentNumber}*.`),
      )
    }
    return lines.join('\n')
  },
} as const

/**
 * "enviar xml 17234", "mandar xml da nota 17234 para cliente", "reenviar o xml", "xml para o cliente": a palavra xml
 * com um pedido de envio (ou o cliente). `null` quando não é este comando.
 */
export function interpretGroupNfeXmlSend(text: string): null | {
  readonly documentNumber: null | string
  readonly mentionsClient: boolean
  readonly resend: boolean
} {
  const normalized = normalizeDriverCommandText(text)
  if (!/\bxmls?\b/u.test(normalized)) return null
  const mentionsClient = /\b(cliente|clientes|destinatario)\b/u.test(normalized)
  const asksToSend = /\b(envi\w*|mand\w*|reenvi\w*|encaminh\w*|compartilh\w*|pass\w*)\b/u.test(
    normalized,
  )
  if (!asksToSend && !mentionsClient) return null
  const digits = normalized.match(/\b\d{3,}\b/u)?.[0]
  return {
    documentNumber: digits === undefined ? null : digits.replace(/^0+/u, ''),
    mentionsClient,
    resend: /\b(de novo|novamente|outra vez|reenvi\w*)\b/u.test(normalized),
  }
}

const sameNumber = (left: string, right: string) =>
  left.replace(/\D/gu, '').replace(/^0+/u, '') === right.replace(/\D/gu, '').replace(/^0+/u, '')

/** A opção do estado (D5) como o envio a aceita de volta; o app e o bot nunca mandam o endereço do cadastro em claro. */
export function nfeXmlRecipientRequestOf(
  option: NfeXmlDeliveryRecipientOption,
): NfeXmlRecipientRequest | null {
  if (option.stopRecipientId !== null) {
    return { kind: 'stop_recipient', stopRecipientId: option.stopRecipientId }
  }
  if (option.contactId !== null) return { contactId: option.contactId, kind: 'contact' }
  if (option.nfeRecipient) return { kind: 'nfe_recipient' }
  return null
}

function readState(turn: GroupFlowTurn): NfeXmlState | undefined {
  const value = (turn.request.state as { readonly nfeXml?: unknown }).nfeXml
  if (typeof value !== 'object' || value === null) return undefined
  const state = value as Partial<NfeXmlState>
  return typeof state.askedAt === 'string' ? (state as NfeXmlState) : undefined
}

function pickNumber(text: string, max: number): number | undefined {
  const normalized = normalizeDriverCommandText(text)
  if (!/^\d{1,2}$/u.test(normalized)) return undefined
  const value = Number(normalized)
  return value >= 1 && value <= max ? value : undefined
}

export function createGroupNfeXmlFlow(ports: GroupNfeXmlPorts) {
  const now = () => ports.clock?.() ?? new Date()

  const continueWith = (step: string, state: NfeXmlState, reply: string): GroupFlowOutcome => ({
    kind: 'continue',
    replies: [reply],
    state: { nfeXml: state },
    step,
  })
  const done = (reply: string): GroupFlowOutcome => ({ kind: 'done', replies: [reply] })

  async function send(
    turn: GroupFlowTurn,
    state: NfeXmlState,
    recipients: readonly NfeXmlRecipientRequest[],
  ): Promise<GroupFlowOutcome> {
    const documentNumber = state.documentNumber ?? ''
    const sent = await ports.send({
      companyId: turn.request.companyId,
      documentId: state.documentId ?? '',
      driverId: turn.request.driverId,
      idempotencyKey: `whatsapp-nfe-xml:${turn.request.id}`,
      recipients: recipients.slice(0, NFE_XML_DELIVERY_MAX_RECIPIENTS),
      resend: state.resend,
    })
    if (sent.kind === 'sent') return done(GROUP_NFE_XML_TEXT.result(documentNumber, sent.results))
    switch (sent.refusal) {
      case 'daily_limit':
        return done(GROUP_NFE_XML_TEXT.dailyLimit(documentNumber))
      case 'not_authorized':
        return done(GROUP_NFE_XML_TEXT.notAuthorized(documentNumber))
      case 'not_found':
        return done(GROUP_NFE_XML_TEXT.notFound(documentNumber))
      case 'failed':
        return done(GROUP_NFE_XML_TEXT.failed(documentNumber))
    }
  }

  /** A nota escolhida: lê os destinatários (D5) e pergunta (confirmação, ou o e-mail quando não há nenhum). */
  async function askRecipients(
    turn: GroupFlowTurn,
    base: NfeXmlState,
    document: { readonly documentId: string; readonly documentNumber: string },
  ): Promise<GroupFlowOutcome> {
    const delivery = await ports.readState({
      companyId: turn.request.companyId,
      documentId: document.documentId,
      driverId: turn.request.driverId,
    })
    if (delivery === null) return done(GROUP_NFE_XML_TEXT.notFound(document.documentNumber))
    const recipients = delivery.recipients
      .filter((option) => option.preselected)
      .flatMap((option) => {
        const request = nfeXmlRecipientRequestOf(option)
        return request === null ? [] : [{ addressMasked: option.addressMasked, request }]
      })
      .slice(0, NFE_XML_DELIVERY_MAX_RECIPIENTS)
    const state: NfeXmlState = {
      askedAt: base.askedAt,
      documentId: document.documentId,
      documentNumber: document.documentNumber,
      recipients,
      resend: base.resend,
    }
    if (recipients.length === 0) {
      return continueWith(
        GROUP_NFE_XML_STEP.address,
        state,
        GROUP_NFE_XML_TEXT.askAddress(document.documentNumber),
      )
    }
    return continueWith(
      GROUP_NFE_XML_STEP.confirm,
      state,
      GROUP_NFE_XML_TEXT.confirm(
        document.documentNumber,
        recipients.map((recipient) => recipient.addressMasked),
      ),
    )
  }

  async function answerChoose(turn: GroupFlowTurn, state: NfeXmlState) {
    const documents = state.documents ?? []
    const index = pickNumber(turn.text, documents.length)
    const typed = normalizeDriverCommandText(turn.text).match(/\b\d{3,}\b/u)?.[0]
    const document =
      index !== undefined
        ? documents[index - 1]
        : typed === undefined
          ? undefined
          : documents.find((candidate) => sameNumber(candidate.documentNumber, typed))
    if (document === undefined) {
      return {
        kind: 'not_understood' as const,
        prompt: formatOptions(
          documents.map((candidate) => ({
            action: `NF \`${candidate.documentNumber}\``,
            icon: '🧾',
          })),
        ),
        reason: 'Responda com o número da opção:',
      }
    }
    return askRecipients(turn, state, document)
  }

  async function answerConfirm(turn: GroupFlowTurn, state: NfeXmlState) {
    const choice = pickNumber(turn.text, 3) ?? confirmWord(turn.text)
    if (choice === 1) {
      return send(
        turn,
        state,
        (state.recipients ?? []).map((recipient) => recipient.request),
      )
    }
    if (choice === 2) {
      return continueWith(
        GROUP_NFE_XML_STEP.address,
        state,
        GROUP_NFE_XML_TEXT.askAddress(state.documentNumber ?? ''),
      )
    }
    if (choice === 3) return done(GROUP_NFE_XML_TEXT.cancelled)
    // E-mail digitado no lugar da opção: é o "outro e-mail" já respondido.
    if (parseContractorReplyEmailAddress(turn.text) !== null) return answerAddress(turn, state)
    return {
      kind: 'not_understood' as const,
      prompt: OPTIONS_CONFIRM,
      reason: 'Responda com o número da opção:',
    }
  }

  async function answerAddress(turn: GroupFlowTurn, state: NfeXmlState) {
    const address = parseContractorReplyEmailAddress(turn.text)
    if (address === null) {
      return {
        kind: 'not_understood' as const,
        prompt: formatReplyHint('Escreva o e-mail, ou *cancelar*.'),
        reason: GROUP_NFE_XML_TEXT.invalidAddress,
      }
    }
    const registered = state.recipients ?? []
    const typedMasked = maskEmailAddress(address)
    const differs =
      registered.length > 0 &&
      !registered.some((recipient) => recipient.addressMasked === typedMasked)
    if (!differs) {
      return send(turn, state, [{ address, kind: 'address', saveToClient: false }])
    }
    return continueWith(
      GROUP_NFE_XML_STEP.merge,
      { ...state, typed: address },
      GROUP_NFE_XML_TEXT.merge(
        registered.map((recipient) => recipient.addressMasked),
        typedMasked,
      ),
    )
  }

  async function answerMerge(turn: GroupFlowTurn, state: NfeXmlState) {
    const choice = pickNumber(turn.text, 3)
    const typed = state.typed
    const registered = (state.recipients ?? []).map((recipient) => recipient.request)
    if (choice === undefined || typed === undefined) {
      return {
        kind: 'not_understood' as const,
        prompt: OPTIONS_MERGE,
        reason: 'Responda com o número da opção:',
      }
    }
    const typedRequest: NfeXmlRecipientRequest = {
      address: typed,
      kind: 'address',
      saveToClient: false,
    }
    if (choice === 1) return send(turn, state, [...registered, typedRequest])
    if (choice === 2) return send(turn, state, [typedRequest])
    return send(turn, state, registered)
  }

  return {
    interpret: interpretGroupNfeXmlSend,

    /** O comando ("enviar xml 17234") ou a opção do menu (sem número). */
    async begin(
      turn: GroupFlowTurn,
      command: { readonly documentNumber: null | string; readonly resend: boolean },
    ): Promise<GroupFlowOutcome> {
      const base: NfeXmlState = { askedAt: now().toISOString(), resend: command.resend }
      const documents = await ports.listDocuments({
        companyId: turn.request.companyId,
        driverId: turn.request.driverId,
      })
      if (command.documentNumber !== null) {
        const wanted = command.documentNumber
        const document = documents.find((candidate) => sameNumber(candidate.documentNumber, wanted))
        if (document === undefined) return done(GROUP_NFE_XML_TEXT.notFound(wanted))
        return askRecipients(turn, base, document)
      }
      if (documents.length === 0) return done(GROUP_NFE_XML_TEXT.noDocuments)
      const atStop = documents.filter((document) => document.atCurrentStop)
      const [single] = atStop.length === 1 ? atStop : documents.length === 1 ? documents : []
      if (single !== undefined) return askRecipients(turn, base, single)
      const candidates = atStop.length > 1 ? atStop : documents
      if (candidates.length > STOP_LIST_VISIBLE_LIMIT) {
        return done(GROUP_NFE_XML_TEXT.askDocumentNumber)
      }
      const listed = candidates.map(({ documentId, documentNumber }) => ({
        documentId,
        documentNumber,
      }))
      return continueWith(
        GROUP_NFE_XML_STEP.choose,
        { ...base, documents: listed },
        GROUP_NFE_XML_TEXT.askDocument(listed),
      )
    },

    async answer(turn: GroupFlowTurn): Promise<GroupFlowOutcome> {
      const state = readState(turn)
      if (state === undefined) return done(GROUP_NFE_XML_TEXT.expired)
      if (now().getTime() - new Date(state.askedAt).getTime() > GROUP_NFE_XML_EXPIRY_MS) {
        return done(GROUP_NFE_XML_TEXT.expired)
      }
      switch (turn.request.step) {
        case GROUP_NFE_XML_STEP.choose:
          return answerChoose(turn, state)
        case GROUP_NFE_XML_STEP.confirm:
          return answerConfirm(turn, state)
        case GROUP_NFE_XML_STEP.address:
          return answerAddress(turn, state)
        case GROUP_NFE_XML_STEP.merge:
          return answerMerge(turn, state)
        default:
          return done(GROUP_NFE_XML_TEXT.expired)
      }
    },
  }
}

/** "sim", "pode", "outro", "cancela": o nome curto da opção da confirmação. */
function confirmWord(text: string): 1 | 2 | 3 | undefined {
  const normalized = normalizeDriverCommandText(text)
  if (/^(sim|s|pode|pode enviar|enviar|envia|manda|ok|confirmo)$/u.test(normalized)) return 1
  if (/^(outro|outro e ?mail|outro email)$/u.test(normalized)) return 2
  if (/^(nao|n|cancela|cancelar)$/u.test(normalized)) return 3
  return undefined
}

export type GroupNfeXmlFlow = ReturnType<typeof createGroupNfeXmlFlow>
