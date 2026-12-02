/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 292 T5 (ampliada pelo Anderson em 04/11): **o pedido no grupo registra qualquer ocorrência
 * ativa, como o WhatsApp do motorista.** Mesmo caminho da spec 248 para a prorrogação: nota → tipo →
 * observação → confirmação → `registerDriverOccurrence`. O que acontece depois (e-mail à contratante,
 * retorno do boleto, alertas) é configuração do tipo, não deste fluxo.
 *
 * - A lista de tipos é a do WhatsApp do motorista (`isOfferedToDriver`): só tipo **ativo** do momento
 *   da nota, já filtrado pela contratante. Tipo desligado não aparece nem casa pelo nome.
 * - Pedido direto numa mensagem só: `@bot prorrogação do boleto 17234` acha a nota pelo número e o tipo
 *   pelo nome; o que faltar é perguntado.
 * - Listas e confirmação em texto numerado (o Evolution não tem botões); a resposta vale pelo número
 *   da opção ou pelo nome (spec 292, de-para).
 * - Spec 293 T15: tipo que pede foto, número do documento do cliente ou valor pago **não é recusado**:
 *   o registro abre a ocorrência em coleta, o bot pede o que falta e o pedido fica no passo `collect`
 *   até a coleta terminar. Assinatura e produtos continuam só no app e voltam com a frase do campo.
 * - Sem valor no texto do grupo: a nota vai pelo número.
 */
import {
  describeDocumentsByStop,
  describeTripSituation,
  type BotStopContext,
} from '../domain/bot-trip-context.policy.js'
import { DRIVER_LIST_HEADING } from '../../whatsapp-commands/domain/whatsapp-driver-list-heading.constant.js'
import { formatSpokenNoteAmount } from '../domain/bot-spoken-note.policy.js'
import { formatBotClock } from '../../whatsapp-commands/domain/whatsapp-stop-card.policy.js'
import {
  formatOptions,
  NOTHING_RECORDED_TEXT,
} from '../../whatsapp-commands/domain/whatsapp-message-format.policy.js'
import type {
  GroupFlowOutcome,
  GroupFlowTurn,
  GroupRequestFlow,
} from './whatsapp-group-request.port.js'

export const GROUP_OCCURRENCE_STEP = {
  collect: 'collect',
  confirm: 'confirm',
  contact: 'contact',
  document: 'document',
  location: 'location',
  note: 'note',
  start: 'start',
  type: 'type',
} as const

/** Notas listadas por número de opção; acima disso o bot pede o número da nota. */
export const GROUP_DOCUMENT_LIST_LIMIT = 40
export const GROUP_OCCURRENCE_NOTE_MAX_LENGTH = 500

export type GroupDriverDocument = {
  /** Onde a nota está na viagem (parada, estado, placa): o bot situa o motorista antes de pedir a nota. */
  readonly stop?: BotStopContext | undefined
  readonly vehiclePlate?: string | undefined
  readonly id: string
  readonly number: string
  /** Spec 292 T9: o que o "Entendi assim" do áudio mostra da nota falada. */
  readonly address?: string
  readonly recipientName?: string
  readonly series?: string
  readonly totalAmount?: string
}
/** Canal do contato do cliente que o tipo pede (spec 281 T8b): e-mail e/ou WhatsApp. */
export type GroupClientContactChannel = 'email' | 'whatsapp'

export type GroupOccurrenceType = {
  /** Os canais de contato do cliente que o tipo pede na abertura; ausente ou vazio é não pedir. */
  readonly contactChannels?: readonly GroupClientContactChannel[] | undefined
  readonly id: string
  readonly name: string
}

/** Contato já cadastrado do cliente da nota, só em forma mascarada (nada em claro no grupo). */
export type GroupClientContact = {
  readonly addressMasked: string
  readonly channel: GroupClientContactChannel
}

export type GroupClientContactAddResult =
  | { readonly kind: 'added'; readonly contact: GroupClientContact }
  /** `reason` já em frase para o grupo (número inválido, limite de contatos, cliente sem cadastro). */
  | { readonly kind: 'refused'; readonly reason: string }

/** O que a nota diz de si para o resumo do registro: a série e o destinatário (vazios quando não se sabe). */
export type GroupOccurrenceNoteSummary = {
  readonly clientName: string
  /** A contratante da nota: o emitente, pelo nome do cadastro de contratantes quando há. */
  readonly contractorName?: string
  /** Quando ficou registrada (ISO); ausente, a linha some. */
  readonly registeredAt?: string
  readonly series: string
  /** Valor total da nota, em texto decimal do banco ("1234.50"); nunca float. */
  readonly totalValue?: string
}

/** "1234.5" → "R$ 1.234,50", só com texto: dinheiro não passa por float. `null` quando não é um decimal. */
export function formatGroupMoney(value: string): null | string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim())
  if (match === null) return null
  const [, sign = '', whole = '0', fraction = ''] = match
  let cents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))
  // Meio para cima no terceiro dígito, como o resto do produto arredonda dinheiro.
  if ((fraction[2] ?? '0') >= '5') cents += 1n
  const reais = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/gu, '.')
  return `${sign === '-' ? '-' : ''}R$ ${reais},${(cents % 100n).toString().padStart(2, '0')}`
}

/** "05/11/2026 às 21:43", no horário de Brasília. */
export function formatGroupDateTime(iso: string): null | string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? ''
  return `${part('day')}/${part('month')}/${part('year')} às ${part('hour')}:${part('minute')}`
}

export type GroupOccurrenceRegistration =
  | { readonly kind: 'registered'; readonly summary?: GroupOccurrenceNoteSummary }
  /** A recusa já em frase para o grupo; `retry` diz para onde voltar (observação ou tipo). */
  | { readonly kind: 'refused'; readonly message: string; readonly retry: 'note' | 'type' | null }
  /** Spec 293 T15: a coleta abriu; `awaitingText` diz se a próxima resposta é em texto. */
  | {
      readonly awaitingText: boolean
      readonly kind: 'collecting'
      readonly replies: readonly string[]
    }

/** A resposta em texto à coleta em aberto; `null` quando o texto não é para ela. */
export type GroupCollectionAnswer = {
  readonly awaitingText: boolean
  readonly replies: readonly string[]
}

export type GroupOccurrenceFlowPorts = {
  /** Spec 292 T9: o nome da contratante (emitente) da nota, para o resumo; vazio quando não há. */
  noteContractor?(input: {
    readonly companyId: string
    readonly documentId: string
  }): Promise<string>
  /**
   * Quem abriu o pedido é motorista ou ajudante da frota (o telefone bate com uma ficha)? Só a
   * tripulação é perguntada pela localização; o atendimento pula o passo. Ausente, todos são.
   */
  isCrewMember?(input: {
    readonly companyId: string
    readonly driverId: string
    readonly phone: string
  }): Promise<boolean>
  /** Spec 292 T6: guarda o contato digitado no cliente da nota (validado e normalizado pela API). */
  addClientContact?(input: {
    readonly address: string
    readonly channel: GroupClientContactChannel
    readonly companyId: string
    readonly documentId: string
    readonly driverId: string
  }): Promise<GroupClientContactAddResult>
  /** Spec 292 T6: os contatos que o cliente da nota já tem (mascarados); vazia é sem contato. */
  listClientContacts?(input: {
    readonly companyId: string
    readonly documentId: string
    readonly driverId: string
  }): Promise<readonly GroupClientContact[]>
  /** As notas das viagens ativas do motorista dono do grupo (regra 6: a nota está com ele). */
  listDriverDocuments(input: {
    readonly companyId: string
    readonly driverId: string
  }): Promise<readonly GroupDriverDocument[]>
  /** Os tipos que o motorista pode registrar nesta nota: ativos, do momento da nota, da contratante. */
  listOccurrenceTypes(input: {
    readonly companyId: string
    readonly documentId: string
  }): Promise<readonly GroupOccurrenceType[]>
  /** Spec 293 T15: a resposta à ocorrência em coleta (número, valor, "pular", "cancelar"). */
  answerCollection(input: {
    readonly companyId: string
    readonly driverId: string
    readonly text: string
  }): Promise<GroupCollectionAnswer | null>
  register(input: {
    readonly companyId: string
    readonly documentId: string
    readonly documentNumber: string
    readonly driverId: string
    /** Por pedido: a confirmação repetida não registra duas vezes. */
    readonly idempotencyKey: string
    readonly note: string
    readonly occurrenceTypeId: string
  }): Promise<GroupOccurrenceRegistration>
}

export const GROUP_OCCURRENCE_TEXT = {
  askContact: (channels: readonly GroupClientContactChannel[]) =>
    [
      '📇 *Contato do cliente para o boleto*',
      `Me passe ${describeChannels(channels)} dele.`,
      '_Sem contato agora? Responda continuar e o boleto volta aqui pelo grupo._',
    ].join('\n'),
  askContactAgain: (known: boolean) =>
    known
      ? '_Responda 1 para usar este contato, ou continuar para o boleto voltar pelo grupo._'
      : '_Se não tiver agora, responda continuar e o boleto volta pelo grupo._',
  askContactKnown: (contacts: readonly GroupClientContact[]) =>
    [
      '📇 *Contato do cliente para o boleto*',
      'O cliente já tem este contato:',
      ...contacts.map((contact) => `> 📱 *${contact.addressMasked}*`),
      '',
      formatOptions([{ action: 'Usar este contato', icon: '✅' }]),
      'Ou escreva outro telefone com DDD ou e-mail.',
      '_Sem contato agora? Responda continuar e o boleto volta aqui pelo grupo._',
    ].join('\n'),
  askDocument: (documents: readonly GroupDriverDocument[]) => {
    const shown = documents.slice(0, GROUP_DOCUMENT_LIST_LIMIT)
    const overflow = documents.length - shown.length
    const situation = describeTripSituation(documents)
    const hasStops = shown.some((document) => document.stop !== undefined)
    return [
      DRIVER_LIST_HEADING.occurrenceDocument,
      ...(situation === null ? [] : ['', situation]),
      '',
      ...(hasStops
        ? describeDocumentsByStop(shown, (document) =>
            describeNoteOption(document as GroupDriverDocument),
          )
        : [
            formatOptions(
              shown.map((document) => ({ action: describeNoteOption(document), icon: '🧾' })),
            ),
          ]),
      ...(overflow > 0 ? [`_E mais ${overflow} nota(s): digite o número da nota._`] : []),
      '',
      '_Responda com o número da opção ou da nota._',
    ].join('\n')
  },
  askNote: [DRIVER_LIST_HEADING.occurrenceNote, 'Escreva agora. _Se não, responda pular._'].join(
    '\n',
  ),
  askLocation: [
    '📍 *Quer enviar a sua localização?* (é opcional)',
    'Compartilhe pelo clipe ➜ *Localização*, ou responda _pular_.',
  ].join('\n'),
  askType: (
    types: readonly GroupOccurrenceType[],
    document: { readonly clientName: string; readonly documentNumber: string },
  ) =>
    [
      DRIVER_LIST_HEADING.occurrenceType,
      `> 🧾 NF \`${document.documentNumber}\`${document.clientName === '' ? '' : ` · ${document.clientName}`}`,
      '',
      formatOptions(types.map((type) => ({ action: type.name, icon: '⚠️' }))),
      '',
      '_Responda com o número ou o nome._',
    ].join('\n'),
  confirm: (
    typeName: string,
    documentNumber: string,
    note: string,
    contact = '',
    where: GroupConfirmDetails = {},
  ) => {
    const details = [
      ...(note === '' ? [] : [`📝 Observação: _${note}_`]),
      ...(contact === '' ? [] : [`📇 Contato: *${contact}*`]),
    ]
    return [
      '📋 *Confira a ocorrência*',
      '',
      `> ⚠️ *${typeName}*`,
      `> 🧾 NF \`${documentNumber}\`${present(where.client) ? ` · *${where.client}*` : ''}`,
      ...(present(where.contractor) ? [`> 🏢 Contratante: ${where.contractor}`] : []),
      ...(present(where.address) ? [`> 📍 ${where.address}`] : []),
      ...(present(where.amount) ? [`> 💰 Valor da nota: *${where.amount}*`] : []),
      ...(where.location === undefined
        ? []
        : [`🗺️ Local da ocorrência: ${mapsLink(where.location)}`]),
      ...(details.length === 0 ? [] : ['', ...details]),
      '',
      '*Posso registrar?*',
      formatOptions([
        { action: 'Sim, registrar', icon: '✅' },
        { action: 'Não, cancelar', icon: '❌' },
      ]),
    ].join('\n')
  },
  contactSaved: (masked: string) => `✅ _Contato anotado: *${masked}*._`,
  declined: NOTHING_RECORDED_TEXT,
  noDocuments: '🔎 *Não encontrei notas na viagem em andamento do motorista deste grupo.*',
  noTypes: '🚫 *Não há tipo de ocorrência ativo para esta nota.*',
  /** O registro do grupo: a nota em citação, a hora e o aviso da contratante (desenho, fluxo 7). */
  registered: (input: {
    readonly clientName?: string
    readonly contact?: string
    readonly documentNumber: string
    readonly registeredAt?: string
    readonly sentToClient?: boolean
    readonly series?: string
    readonly typeName: string
  }) => {
    const when = input.registeredAt === undefined ? null : formatBotClock(input.registeredAt)
    const series = present(input.series) ? `/${input.series}` : ''
    return [
      `✅ *Ocorrência registrada*${when === null ? '' : ` · ${when}`}`,
      '',
      `> ⚠️ *${input.typeName}*`,
      `> 🧾 NF \`${input.documentNumber}${series}\`${present(input.clientName) ? ` · *${input.clientName}*` : ''}`,
      ...(present(input.contact) ? [`> 📇 Contato: *${input.contact}*`] : []),
      '',
      input.sentToClient === true
        ? '📨 Assim que a contratante responder, o boleto segue para o cliente e eu aviso aqui.'
        : '📨 Assim que a contratante responder com o boleto, eu envio por aqui.',
    ].join('\n')
  },
} as const

/** Spec 292 T9: o que o resumo mostra da nota (contratante, cliente, endereço, valor) e o local. */
export type GroupConfirmDetails = {
  readonly address?: string
  /** Já formatado ("R$ 33.480,00"). */
  readonly amount?: string
  readonly client?: string
  readonly contractor?: string
  readonly location?: GroupSharedLocation
}

const present = (value: string | undefined): value is string => value !== undefined && value !== ''

/** Spec 292 T9: a localização que o motorista compartilhou no passo `location`. */
export type GroupSharedLocation = { readonly latitude: number; readonly longitude: number }

/** O ponto como link do Google Maps (o mesmo que o WhatsApp abre). */
export function mapsLink({ latitude, longitude }: GroupSharedLocation): string {
  return `https://maps.google.com/?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`
}

/** A nota que a pergunta do tipo cita: o estado guarda o cliente e o número da nota já escolhida. */
function askTypeDocumentOf(state: FlowState): {
  readonly clientName: string
  readonly documentNumber: string
} {
  return { clientName: state.documentClient ?? '', documentNumber: state.documentNumber ?? '' }
}

function describeNoteOption(document: GroupDriverDocument): string {
  return present(document.recipientName)
    ? `NF \`${document.number}\` · *${document.recipientName}*`
    : `NF \`${document.number}\``
}

function describeChannels(channels: readonly GroupClientContactChannel[]): string {
  if (channels.length === 2) return 'o telefone (WhatsApp) ou o e-mail'
  return channels[0] === 'whatsapp' ? 'o telefone (WhatsApp com DDD)' : 'o e-mail'
}

const REASON = {
  contact: 'preciso de um telefone com DDD ou de um e-mail',
  collect: 'mande o que foi pedido, ou responda "pular" se o item não for obrigatório',
  confirm: 'responda 1 para sim ou 2 para não',
  document: 'não achei essa nota na viagem do motorista',
  location: 'responda _enviei_ depois de compartilhar a localização, ou _pular_',
  noteIsAnOption:
    'isso parece a resposta de uma pergunta anterior; se for mesmo a observação, escreva com mais detalhe',
  noteTooLong: `a observação passa de ${GROUP_OCCURRENCE_NOTE_MAX_LENGTH} caracteres`,
  type: 'não achei esse tipo de ocorrência na lista',
} as const

const YES = new Set(['1', 'sim', 's', 'confirmo', 'confirma', 'ok', 'pode'])
const NO = new Set(['2', 'nao', 'n'])
const SKIP = new Set(['pular', 'pula', 'sem', 'nao', 'continuar', 'seguir', '-'])
const LOCATION_SENT = new Set(['enviei', 'enviado', 'mandei', 'mandado', 'pronto', 'ok'])
const SKIP_CONTACT = new Set([
  'continuar',
  'pular',
  'pula',
  'sem',
  'sem contato',
  'nao',
  'seguir',
  '-',
])
const EMAIL_PATTERN = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/u

/** Vai ao `state` (jsonb) do pedido; `undefined` some na gravação. */
type FlowState = {
  /** Spec 292 T9: o endereço da parada da nota (só para o resumo). */
  readonly documentAddress?: string | undefined
  /** Spec 292 T9: o valor (decimal em texto), o cliente e a contratante da nota, para o resumo. */
  readonly documentAmount?: string | undefined
  readonly documentClient?: string | undefined
  readonly documentContractor?: string | undefined
  readonly documentId?: string | undefined
  readonly documentNumber?: string | undefined
  readonly contactChannels?: readonly GroupClientContactChannel[] | undefined
  /** O contato escolhido, já mascarado (só para repetir na confirmação). */
  readonly contactMasked?: string | undefined
  readonly documents?: readonly GroupDriverDocument[] | undefined
  /** Contatos já cadastrados oferecidos no passo `contact`. */
  readonly knownContacts?: readonly GroupClientContact[] | undefined
  /** Spec 292 T9: a localização compartilhada no passo `location` (só para o resumo). */
  readonly location?: GroupSharedLocation | undefined
  readonly note?: string | undefined
  readonly typeId?: string | undefined
  /** O pedido como veio no início ("preciso de uma prorrogação de boleto"): pista do tipo depois da nota. */
  readonly typeHint?: string | undefined
  readonly typeName?: string | undefined
  readonly types?: readonly GroupOccurrenceType[] | undefined
}

/**
 * O fluxo da ocorrência e a pergunta que o menu do motorista faz antes de abri-lo: a frase pede ocorrência? A
 * primeira frase do grupo que não é comando caía aqui e virava "Qual ocorrência?" ("chegou 22949", "parada 3").
 */
export type GroupOccurrenceFlow = GroupRequestFlow & {
  isOccurrenceRequest(turn: GroupFlowTurn): Promise<boolean>
}

/** A palavra que pede ocorrência, com o erro de digitação comum. */
export const OCCURRENCE_REQUEST_WORDS: ReadonlySet<string> = new Set([
  'ocorrencia',
  'ocorrencias',
  'ocorencia',
])

export function createGroupOccurrenceFlow(ports: GroupOccurrenceFlowPorts): GroupOccurrenceFlow {
  const continueWith = (
    step: string,
    state: FlowState,
    replies: readonly string[],
  ): GroupFlowOutcome => ({ kind: 'continue', replies, state, step })

  /** Com a nota escolhida: tipo já dito (pedido direto) ou a lista de tipos. */
  async function afterDocument(
    turn: GroupFlowTurn,
    state: FlowState,
    document: GroupDriverDocument,
    typeHint: string,
  ): Promise<GroupFlowOutcome> {
    const types = await ports.listOccurrenceTypes({
      companyId: turn.request.companyId,
      documentId: document.id,
    })
    if (types.length === 0) return { kind: 'done', replies: [GROUP_OCCURRENCE_TEXT.noTypes] }
    const contractor =
      ports.noteContractor === undefined
        ? ''
        : await ports
            .noteContractor({ companyId: turn.request.companyId, documentId: document.id })
            .catch(() => '')
    const next: FlowState = {
      ...state,
      documentAddress: document.address === '' ? undefined : document.address,
      documentAmount: document.totalAmount === '' ? undefined : document.totalAmount,
      documentClient: document.recipientName === '' ? undefined : document.recipientName,
      documentContractor: contractor === '' ? undefined : contractor,
      documentId: document.id,
      documentNumber: document.number,
      documents: undefined,
      typeHint: undefined,
      types,
    }
    const type = typeHint === '' ? undefined : findTypeByName(types, typeHint)
    if (type !== undefined) return afterType(turn, next, type)
    return continueWith(GROUP_OCCURRENCE_STEP.type, next, [
      GROUP_OCCURRENCE_TEXT.askType(types, {
        clientName: document.recipientName ?? '',
        documentNumber: document.number,
      }),
    ])
  }

  async function afterType(
    turn: GroupFlowTurn,
    state: FlowState,
    type: GroupOccurrenceType,
  ): Promise<GroupFlowOutcome> {
    const base: FlowState = {
      ...state,
      contactChannels: undefined,
      contactMasked: undefined,
      knownContacts: undefined,
      typeId: type.id,
      typeName: type.name,
      types: undefined,
    }
    const channels = type.contactChannels ?? []
    if (
      channels.length === 0 ||
      ports.addClientContact === undefined ||
      ports.listClientContacts === undefined ||
      state.documentId === undefined
    ) {
      return continueWith(GROUP_OCCURRENCE_STEP.note, base, [GROUP_OCCURRENCE_TEXT.askNote])
    }
    const known = (
      await ports.listClientContacts({
        companyId: turn.request.companyId,
        documentId: state.documentId,
        driverId: turn.request.driverId,
      })
    ).filter((contact) => channels.includes(contact.channel))
    if (known.length > 0) {
      return continueWith(
        GROUP_OCCURRENCE_STEP.contact,
        { ...base, contactChannels: channels, knownContacts: known },
        [GROUP_OCCURRENCE_TEXT.askContactKnown(known)],
      )
    }
    return continueWith(GROUP_OCCURRENCE_STEP.contact, { ...base, contactChannels: channels }, [
      GROUP_OCCURRENCE_TEXT.askContact(channels),
    ])
  }

  async function answerContact(turn: GroupFlowTurn, state: FlowState): Promise<GroupFlowOutcome> {
    const channels = state.contactChannels ?? []
    const known = state.knownContacts ?? []
    const text = turn.text.trim()
    const toNote = (next: FlowState, replies: readonly string[]) =>
      continueWith(GROUP_OCCURRENCE_STEP.note, { ...next, knownContacts: undefined }, [
        ...replies,
        GROUP_OCCURRENCE_TEXT.askNote,
      ])
    if (SKIP_CONTACT.has(normalize(text))) return toNote(state, [])
    if (known.length > 0 && normalize(text) === '1') {
      return toNote({ ...state, contactMasked: known.map((c) => c.addressMasked).join(', ') }, [])
    }
    const channel: GroupClientContactChannel | null = EMAIL_PATTERN.test(text)
      ? 'email'
      : text.replace(/\D/gu, '').length >= 10 && !/[a-z@]/iu.test(text)
        ? 'whatsapp'
        : null
    if (channel === null || !channels.includes(channel) || ports.addClientContact === undefined) {
      return {
        kind: 'not_understood',
        prompt: GROUP_OCCURRENCE_TEXT.askContactAgain(known.length > 0),
        reason: REASON.contact,
      }
    }
    const added = await ports.addClientContact({
      address: text,
      channel,
      companyId: turn.request.companyId,
      documentId: state.documentId ?? '',
      driverId: turn.request.driverId,
    })
    if (added.kind === 'refused') {
      return {
        kind: 'not_understood',
        prompt: GROUP_OCCURRENCE_TEXT.askContactAgain(known.length > 0),
        reason: added.reason,
      }
    }
    return toNote({ ...state, contactMasked: added.contact.addressMasked }, [
      GROUP_OCCURRENCE_TEXT.contactSaved(added.contact.addressMasked),
    ])
  }

  async function register(turn: GroupFlowTurn, state: FlowState): Promise<GroupFlowOutcome> {
    const { documentId, documentNumber = '', note = '', typeId, typeName = '' } = state
    if (documentId === undefined || typeId === undefined) {
      return { kind: 'done', replies: [GROUP_OCCURRENCE_TEXT.declined] }
    }
    const result = await ports.register({
      companyId: turn.request.companyId,
      documentId,
      documentNumber,
      driverId: turn.request.driverId,
      idempotencyKey: `whatsapp-group-request:${turn.request.id}`,
      note,
      occurrenceTypeId: typeId,
    })
    if (result.kind === 'registered') {
      return {
        kind: 'done',
        replies: [
          GROUP_OCCURRENCE_TEXT.registered({
            ...(result.summary?.registeredAt === undefined
              ? {}
              : { registeredAt: result.summary.registeredAt }),
            clientName: result.summary?.clientName ?? '',
            contact: state.contactMasked ?? '',
            documentNumber,
            sentToClient: state.contactMasked !== undefined,
            series: result.summary?.series ?? '',
            typeName,
          }),
        ],
      }
    }
    if (result.kind === 'collecting') return collecting(result)
    if (result.retry === 'note') {
      return continueWith(GROUP_OCCURRENCE_STEP.note, state, [result.message])
    }
    if (result.retry === 'type') {
      const types = await ports.listOccurrenceTypes({
        companyId: turn.request.companyId,
        documentId,
      })
      const remaining = types.filter((type) => type.id !== typeId)
      if (remaining.length === 0) return { kind: 'done', replies: [result.message] }
      return continueWith(
        GROUP_OCCURRENCE_STEP.type,
        { ...state, typeId: undefined, typeName: undefined, types: remaining },
        [result.message, GROUP_OCCURRENCE_TEXT.askType(remaining, askTypeDocumentOf(state))],
      )
    }
    return { kind: 'done', replies: [result.message] }
  }

  async function answerStep(turn: GroupFlowTurn): Promise<GroupFlowOutcome> {
    {
      const state = turn.request.state as FlowState
      const text = turn.text

      switch (turn.request.step) {
        case GROUP_OCCURRENCE_STEP.collect: {
          const answered = await ports.answerCollection({
            companyId: turn.request.companyId,
            driverId: turn.request.driverId,
            text,
          })
          if (answered === null)
            return { kind: 'not_understood', prompt: '', reason: REASON.collect }
          return collecting(answered)
        }
        case GROUP_OCCURRENCE_STEP.document: {
          const documents = state.documents ?? []
          const document = pickDocument(documents, text)
          if (document === undefined) {
            return {
              kind: 'not_understood',
              prompt: GROUP_OCCURRENCE_TEXT.askDocument(documents),
              reason: REASON.document,
            }
          }
          return afterDocument(turn, state, document, state.typeHint ?? '')
        }
        case GROUP_OCCURRENCE_STEP.type: {
          const types = state.types ?? []
          const type = pickOption(types, text) ?? findTypeByName(types, text)
          if (type === undefined) {
            return {
              kind: 'not_understood',
              prompt: GROUP_OCCURRENCE_TEXT.askType(types, askTypeDocumentOf(state)),
              reason: REASON.type,
            }
          }
          return afterType(turn, state, type)
        }
        case GROUP_OCCURRENCE_STEP.contact:
          return answerContact(turn, state)
        case GROUP_OCCURRENCE_STEP.note: {
          if (text.length > GROUP_OCCURRENCE_NOTE_MAX_LENGTH) {
            return {
              kind: 'not_understood',
              prompt: GROUP_OCCURRENCE_TEXT.askNote,
              reason: REASON.noteTooLong,
            }
          }
          if (/^\d{1,2}$/u.test(text.trim())) {
            return {
              kind: 'not_understood',
              prompt: GROUP_OCCURRENCE_TEXT.askNote,
              reason: REASON.noteIsAnOption,
            }
          }
          const note = SKIP.has(normalize(text)) ? '' : text
          const crew =
            ports.isCrewMember === undefined ||
            (await ports.isCrewMember({
              companyId: turn.request.companyId,
              driverId: turn.request.driverId,
              phone: turn.request.ownerNumber,
            }))
          if (!crew) return confirmOutcome({ ...state, note })
          return continueWith(GROUP_OCCURRENCE_STEP.location, { ...state, note }, [
            GROUP_OCCURRENCE_TEXT.askLocation,
          ])
        }
        case GROUP_OCCURRENCE_STEP.location: {
          const answer = normalize(text)
          if (!SKIP.has(answer) && !LOCATION_SENT.has(answer)) {
            return {
              kind: 'not_understood',
              prompt: GROUP_OCCURRENCE_TEXT.askLocation,
              reason: REASON.location,
            }
          }
          return confirmOutcome(state)
        }
        case GROUP_OCCURRENCE_STEP.confirm: {
          const answer = normalize(text)
          if (YES.has(answer)) return register(turn, state)
          if (NO.has(answer)) return { kind: 'done', replies: [GROUP_OCCURRENCE_TEXT.declined] }
          return {
            kind: 'not_understood',
            prompt: confirmText(state),
            reason: REASON.confirm,
          }
        }
        default:
          return { kind: 'done', replies: [GROUP_OCCURRENCE_TEXT.declined] }
      }
    }
  }

  const confirmOutcome = (state: FlowState): GroupFlowOutcome =>
    continueWith(GROUP_OCCURRENCE_STEP.confirm, state, [confirmText(state)])

  return {
    locationReceived(turn) {
      if (turn.request.step !== GROUP_OCCURRENCE_STEP.location) return null
      const state = turn.request.state as FlowState
      if (!present(state.typeName) || !present(state.documentNumber)) return null
      return confirmOutcome(
        turn.location === undefined ? state : { ...state, location: turn.location },
      )
    },

    async answer(turn) {
      const outcome = await answerStep(turn)
      // Quando outra pessoa responde pelo dono (marcando o bot), o grupo vê quem respondeu e o quê.
      if (
        outcome.kind === 'continue' &&
        turn.sender !== turn.request.ownerNumber &&
        turn.text.length <= 40
      ) {
        const who = turn.senderName === null || turn.senderName === '' ? 'Alguém' : turn.senderName
        return {
          ...outcome,
          replies: [`👤 *${who}* respondeu: _${turn.text}_`, ...outcome.replies],
        }
      }
      return outcome
    },

    initialStep: GROUP_OCCURRENCE_STEP.start,

    /** A palavra "ocorrência" ou o nome de um tipo da nota citada (ou da primeira) no texto. */
    async isOccurrenceRequest(turn) {
      const said = normalize(turn.text)
      if (said.split(' ').some((word) => OCCURRENCE_REQUEST_WORDS.has(word))) return true
      if (!/[a-z]/u.test(said)) return false
      const documents = await ports.listDriverDocuments({
        companyId: turn.request.companyId,
        driverId: turn.request.driverId,
      })
      const target =
        documents.find((document) =>
          tokensOf(turn.text).includes(document.number.replace(/^0+/u, '')),
        ) ?? documents[0]
      if (target === undefined) return false
      const types = await ports.listOccurrenceTypes({
        companyId: turn.request.companyId,
        documentId: target.id,
      })
      return findTypeByName(types, turn.text) !== undefined
    },

    async start(turn) {
      const documents = await ports.listDriverDocuments({
        companyId: turn.request.companyId,
        driverId: turn.request.driverId,
      })
      if (documents.length === 0)
        return { kind: 'done', replies: [GROUP_OCCURRENCE_TEXT.noDocuments] }

      // Pedido direto: o número da nota no texto, e o resto do texto como pista do tipo.
      const mentioned = documents.find((document) =>
        tokensOf(turn.text).includes(document.number.replace(/^0+/u, '')),
      )
      if (mentioned !== undefined) {
        return afterDocument(turn, {}, mentioned, turn.text)
      }
      if (documents.length === 1 && documents[0] !== undefined) {
        return afterDocument(turn, {}, documents[0], turn.text)
      }
      const typeHint = turn.text.trim()
      return continueWith(
        GROUP_OCCURRENCE_STEP.document,
        typeHint === '' ? { documents } : { documents, typeHint },
        [GROUP_OCCURRENCE_TEXT.askDocument(documents)],
      )
    },
  }
}

/** A coleta que espera texto segura o pedido; a que espera foto (ou terminou) fecha, e a foto chega sozinha. */
function collecting(answer: GroupCollectionAnswer): GroupFlowOutcome {
  return answer.awaitingText
    ? { kind: 'continue', replies: answer.replies, state: {}, step: GROUP_OCCURRENCE_STEP.collect }
    : { kind: 'done', replies: answer.replies }
}

/** Número da nota (sem zeros à esquerda) vence; senão o número da opção, se a lista foi mostrada. */
function pickDocument(
  documents: readonly GroupDriverDocument[],
  text: string,
): GroupDriverDocument | undefined {
  const digits = text.replace(/\D/gu, '').replace(/^0+/u, '')
  if (digits === '') return undefined
  const byNumber = documents.find((document) => document.number.replace(/^0+/u, '') === digits)
  if (byNumber !== undefined) return byNumber
  return pickOption(documents.slice(0, GROUP_DOCUMENT_LIST_LIMIT), text)
}

function pickOption<T>(options: readonly T[], text: string): T | undefined {
  const trimmed = text.trim().replace(/[.)]$/u, '')
  if (!/^\d{1,2}$/u.test(trimmed)) return undefined
  return options[Number(trimmed) - 1]
}

/** O nome inteiro no texto, ou todas as palavras fortes (4+ letras) do nome. */
export function findTypeByName(
  types: readonly GroupOccurrenceType[],
  text: string,
): GroupOccurrenceType | undefined {
  const said = normalize(text)
  if (said === '') return undefined
  const stems = new Set(said.split(' ').map(stem))
  const matches = types.filter((type) => {
    const name = normalize(type.name)
    if (name !== '' && said.includes(name)) return true
    const strong = name.split(' ').filter((word) => word.length >= 4)
    return strong.length > 0 && strong.every((word) => stems.has(stem(word)))
  })
  return matches.length === 1 ? matches[0] : undefined
}

/** Plural e "-ção/-ções" contam como a mesma palavra ("boletos" = "boleto", "prorrogações" = "prorrogação"). */
function stem(word: string): string {
  return word.replace(/(coes|cao)$/u, 'c').replace(/s$/u, '')
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

/**
 * Os números do texto, e também os grupos de dígitos separados só por espaço, vírgula, ponto ou hífen
 * juntos: a transcrição do áudio fala a nota em pedaços ("89, 98, 77" é a 899877).
 */
function tokensOf(text: string): string[] {
  const groups = text.match(/\d+(?:[\s.,-]+\d+)+/gu) ?? []
  return [...text.split(/[^0-9]+/u), ...groups.map((group) => group.replace(/\D/gu, ''))]
    .filter((token) => token !== '')
    .map((token) => token.replace(/^0+/u, ''))
}

/** O resumo para confirmar: tipo, nota, endereço da nota, local da ocorrência, observação, contato. */
function confirmText(state: FlowState): string {
  return GROUP_OCCURRENCE_TEXT.confirm(
    state.typeName ?? '',
    state.documentNumber ?? '',
    state.note ?? '',
    state.contactMasked ?? '',
    {
      ...(state.documentAddress === undefined ? {} : { address: state.documentAddress }),
      ...(state.documentAmount === undefined
        ? {}
        : { amount: formatSpokenNoteAmount(state.documentAmount) }),
      ...(state.documentClient === undefined ? {} : { client: state.documentClient }),
      ...(state.documentContractor === undefined ? {} : { contractor: state.documentContractor }),
      ...(state.location === undefined ? {} : { location: state.location }),
    },
  )
}
