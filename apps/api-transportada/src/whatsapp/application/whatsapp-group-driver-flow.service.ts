/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 293 T12: **o roteador do pedido no grupo do motorista.** Decide, pelo texto, qual fluxo atende:
 *
 * - `@bot` sozinho: o menu numerado (decisão da 293, 3.1);
 * - "saí" / "cheguei" (comando direto, mesma gramática da conversa individual): fluxo das paradas;
 * - o resto: o fluxo de ocorrência da spec 292 (que já entende "prorrogação do boleto 17234").
 *
 * Os passos do fluxo das paradas ganham o prefixo `stop.` e o menu é o passo `menu`; os do fluxo de
 * ocorrência ficam como sempre foram, então pedido aberto antes do deploy continua andando.
 *
 * Spec 293 T15: "entreguei 17234" (e o item "Entreguei" do menu) abre a entrega em preparo da nota, com
 * o prefixo `delivery.`; o texto que responde a uma entrega em preparo (quem recebeu, nome, "pular",
 * 1/2) vai para ela antes de virar ocorrência. O lote e o "devolvi" ficam para a T13.
 */
import { interpretWhatsAppDriverEventCommand } from '../../whatsapp-commands/domain/whatsapp-driver-event-command.policy.js'
import {
  interpretDriverStopCommand,
  isWordOf,
  normalizeDriverCommandText,
  WHATSAPP_DRIVER_STOP_COMMAND,
  type WhatsAppDriverStopCommandEvent,
} from '../../whatsapp-commands/domain/whatsapp-driver-command.policy.js'
import {
  interpretDriverChoice,
  DRIVER_CHOICE,
} from '../../whatsapp-commands/domain/whatsapp-driver-choice.policy.js'
import { canAskRouteOffer } from '../../whatsapp-commands/domain/driver-open-question.policy.js'
import { ROUTE_OFFER_TEXT } from '../../whatsapp-commands/domain/whatsapp-driver-route-offer.policy.js'
import {
  describeJourneyOptions,
  JOURNEY_ACTION,
  JOURNEY_STEP,
  JOURNEY_TEXT,
  pickJourneyAction,
  readJourneyActions,
  type JourneyAction,
} from '../../whatsapp-commands/domain/whatsapp-driver-journey.policy.js'
import {
  formatOptions,
  formatReplyHint,
} from '../../whatsapp-commands/domain/whatsapp-message-format.policy.js'
import { DRIVER_STOP_REMINDER_CHOICE_ACTION as REMINDER_ACTION } from '../../driver-stop-reminders/domain/driver-stop-reminder.constant.js'
import type { WhatsAppRouteContinuation } from '../../whatsapp-commands/application/whatsapp-delivery-preparation.service.js'
import { GROUP_DELIVERY_STEP } from './whatsapp-group-delivery-flow.service.js'
import {
  GROUP_OCCURRENCE_STEP,
  OCCURRENCE_REQUEST_WORDS,
} from './whatsapp-group-occurrence-flow.service.js'
import { GROUP_STOP_STEP } from './whatsapp-group-stop-flow.service.js'
import { GROUP_TRIP_CLOSE_STEP } from './whatsapp-group-trip-close-flow.service.js'
import { GROUP_REMINDER_STEP } from './whatsapp-group-reminder-flow.service.js'
import type { GroupReminderFlow } from './whatsapp-group-reminder-flow.service.js'
import { GROUP_RETURN_STEP } from './whatsapp-group-return-flow.service.js'
import type { createGroupReturnFlow } from './whatsapp-group-return-flow.service.js'
import type { GroupBoletoResend } from './whatsapp-group-boleto-resend.service.js'
import { GROUP_NFE_XML_STEP, type GroupNfeXmlFlow } from './whatsapp-group-nfe-xml.service.js'
import {
  GROUP_CORRECTION_LETTER_MENU_ACTION,
  GROUP_CORRECTION_LETTER_STEP,
  GROUP_CORRECTION_LETTER_STEP_PREFIX,
} from './whatsapp-group-correction-letter.constant.js'
import type { GroupCorrectionLetterFlow } from './whatsapp-group-correction-letter.service.js'
import type { createGroupDeliveryFlow } from './whatsapp-group-delivery-flow.service.js'
import type { createGroupTripCloseFlow } from './whatsapp-group-trip-close-flow.service.js'
import type { createGroupStopFlow } from './whatsapp-group-stop-flow.service.js'
import {
  GROUP_XML_ORIENTATION,
  type GroupFlowOutcome,
  type GroupFlowTurn,
  type GroupRequestFlow,
} from './whatsapp-group-request.port.js'

export const GROUP_DRIVER_STEP = {
  closePrefix: 'close.',
  /** Spec 350 D5: a carta de correção da nota (escolha da nota). */
  correctionLetterPrefix: GROUP_CORRECTION_LETTER_STEP_PREFIX,
  deliveryPrefix: 'delivery.',
  journeyPrefix: 'journey.',
  menu: 'menu',
  /** Spec 349 T6: "enviar xml" ao cliente (escolha da nota, confirmação, e-mail, D13). */
  nfeXmlPrefix: 'xml.',
  reminderPrefix: 'reminder.',
  returnPrefix: 'return.',
  routePrefix: 'route.',
  stopPrefix: 'stop.',
} as const

/** Spec 294 RF8: o passo que espera o "1 - Sim, iniciar rota / 2 - Agora não" da próxima parada. */
export const GROUP_ROUTE_STEP = { offer: 'offer' } as const

export type GroupStepOwner =
  | 'close'
  | 'correctionLetter'
  | 'delivery'
  | 'journey'
  | 'menu'
  | 'nfeXml'
  | 'occurrence'
  | 'reminder'
  | 'return'
  | 'route'
  | 'stop'

/** Quem é dono de cada passo guardado no pedido. Só a ocorrência e o menu andam sem prefixo. */
export const GROUP_STEP_REGISTRY: readonly {
  readonly owner: string
  readonly prefix: string
  readonly steps: readonly string[]
}[] = [
  { owner: 'menu', prefix: '', steps: [GROUP_DRIVER_STEP.menu] },
  { owner: 'occurrence', prefix: '', steps: Object.values(GROUP_OCCURRENCE_STEP) },
  {
    owner: 'delivery',
    prefix: GROUP_DRIVER_STEP.deliveryPrefix,
    steps: Object.values(GROUP_DELIVERY_STEP),
  },
  { owner: 'route', prefix: GROUP_DRIVER_STEP.routePrefix, steps: Object.values(GROUP_ROUTE_STEP) },
  {
    owner: 'close',
    prefix: GROUP_DRIVER_STEP.closePrefix,
    steps: Object.values(GROUP_TRIP_CLOSE_STEP),
  },
  { owner: 'stop', prefix: GROUP_DRIVER_STEP.stopPrefix, steps: Object.values(GROUP_STOP_STEP) },
  /** O menu das ações da parada (evento repetido, baixa pendente, próxima rota). */
  { owner: 'journey', prefix: GROUP_DRIVER_STEP.journeyPrefix, steps: Object.values(JOURNEY_STEP) },
  /** Spec 299 RF14: a pergunta do lembrete da parada (1 chegou · 2 entregou · 3 ocorrência · 4 adia). */
  {
    owner: 'reminder',
    prefix: GROUP_DRIVER_STEP.reminderPrefix,
    steps: Object.values(GROUP_REMINDER_STEP),
  },
  /** "Não entreguei": o motivo da lista fechada. */
  {
    owner: 'return',
    prefix: GROUP_DRIVER_STEP.returnPrefix,
    steps: Object.values(GROUP_RETURN_STEP),
  },
  /** Spec 349 T6: o XML da NF-e ao cliente. */
  {
    owner: 'nfeXml',
    prefix: GROUP_DRIVER_STEP.nfeXmlPrefix,
    steps: Object.values(GROUP_NFE_XML_STEP),
  },
  /** Spec 350 D5: a carta de correção da nota ao motorista. */
  {
    owner: 'correctionLetter',
    prefix: GROUP_DRIVER_STEP.correctionLetterPrefix,
    steps: Object.values(GROUP_CORRECTION_LETTER_STEP),
  },
]

/** Os nomes de passo (com prefixo) declarados por mais de um fluxo; vazio quando cada um tem um dono. */
export function findDuplicateGroupSteps(registry: typeof GROUP_STEP_REGISTRY): string[] {
  const seen = new Set<string>()
  const duplicated = new Set<string>()
  for (const entry of registry) {
    for (const step of entry.steps) {
      const qualified = `${entry.prefix}${step}`
      if (seen.has(qualified)) duplicated.add(step)
      seen.add(qualified)
    }
  }
  return [...duplicated]
}

function ownerOfStep(step: string): GroupStepOwner | undefined {
  for (const entry of GROUP_STEP_REGISTRY) {
    if (entry.steps.some((inner) => `${entry.prefix}${inner}` === step)) {
      return entry.owner as GroupStepOwner
    }
  }
  return undefined
}

/** A ação do lembrete que carrega só o número da nota (a chegada leva também a parada). */
const REMINDER_JOURNEY_KIND = {
  [REMINDER_ACTION.DELIVERED]: JOURNEY_ACTION.deliver,
  [REMINDER_ACTION.NOT_DELIVERED]: JOURNEY_ACTION.return,
  [REMINDER_ACTION.OCCURRENCE]: JOURNEY_ACTION.occurrence,
} as const

type RouteOfferState = {
  readonly routeOffer?: {
    readonly documentNumber?: string | undefined
    readonly stopId: string
  }
}

type MenuItem =
  | {
      readonly kind: 'stop'
      readonly event: WhatsAppDriverStopCommandEvent
      readonly icon: string
      readonly action: string
    }
  | { readonly kind: 'deliver'; readonly icon: string; readonly action: string }
  | { readonly kind: 'return'; readonly icon: string; readonly action: string }
  | { readonly kind: 'occurrence'; readonly icon: string; readonly action: string }
  /** Spec 308 D2.4: só no chat direto de quem tem envio de XML liberado; apenas orienta. */
  | { readonly kind: 'xml'; readonly icon: string; readonly action: string }
  /** Spec 349 T6 (D9): o XML da nota ao cliente de entrega, por e-mail. */
  | { readonly kind: 'nfe_xml'; readonly icon: string; readonly action: string }
  /** Spec 350 D5: o PDF e o XML da carta de correção da nota, no chat. */
  | { readonly kind: 'correction_letter'; readonly icon: string; readonly action: string }
  /** Só no chat direto de quem tem `expenses.manage`: entrega a conversa ao assistente de contas. */
  | { readonly kind: 'expenses'; readonly icon: string; readonly action: string }

/** A ordem do menu (spec 300 RF8: "Não entreguei" é a 4). O ícone só enfeita: a escolha é pelo número ou pelo nome. */
export const GROUP_DRIVER_MENU: readonly MenuItem[] = [
  {
    action: 'Saí para a entrega',
    event: WHATSAPP_DRIVER_STOP_COMMAND.depart,
    icon: '🚚',
    kind: 'stop',
  },
  { action: 'Cheguei', event: WHATSAPP_DRIVER_STOP_COMMAND.arrive, icon: '📍', kind: 'stop' },
  { action: 'Entreguei', icon: '✅', kind: 'deliver' },
  { action: 'Não entreguei', icon: '↩️', kind: 'return' },
  { action: 'Ocorrência', icon: '⚠️', kind: 'occurrence' },
]

const XML_MENU_ITEM: MenuItem = { action: 'Enviar XML das notas', icon: '📄', kind: 'xml' }
const NFE_XML_MENU_ITEM: MenuItem = { action: 'Enviar XML ao cliente', icon: '📧', kind: 'nfe_xml' }
const CORRECTION_LETTER_MENU_ITEM: MenuItem = {
  action: GROUP_CORRECTION_LETTER_MENU_ACTION,
  icon: '📝',
  kind: 'correction_letter',
}
const EXPENSES_MENU_ITEM: MenuItem = { action: 'Lançar conta', icon: '💰', kind: 'expenses' }

const MENU_TITLE = '*O que você quer lançar?*'
const MENU_REPLY_HINT = formatReplyHint('Responda com o número.')
const MENU_NOT_UNDERSTOOD_REASON = 'Responda com o número da opção:'

const menuOf = (items: readonly MenuItem[]) =>
  [MENU_TITLE, formatOptions(items), '', MENU_REPLY_HINT].join('\n')

export const GROUP_DRIVER_TEXT = {
  menu: menuOf(GROUP_DRIVER_MENU),
  /** O "não entendi" do menu repete só as opções (o `prompt`), sem o título nem a instrução. */
  notUnderstoodReason: MENU_NOT_UNDERSTOOD_REASON,
} as const

export function createGroupDriverFlow(flows: {
  /** Spec 292 T7: "pedir boleto de novo"; ausente, o texto segue para o fluxo de ocorrência como antes. */
  readonly boletoResend?: GroupBoletoResend
  /** Spec 350 D5: ausente, a opção "Carta de correção" não existe. */
  readonly correctionLetter?: GroupCorrectionLetterFlow
  /** Spec 293 T15: ausente, "entreguei" segue para o fluxo de ocorrência como antes. */
  readonly delivery?: ReturnType<typeof createGroupDeliveryFlow>
  /** "Lançar conta" do menu do 1:1: entrega a conversa ao assistente de contas; ausente, a opção não existe. */
  readonly expenses?: {
    start(input: { readonly companyId: string; readonly phone: string }): Promise<void>
  }
  /** Spec 349 T6: "enviar xml" ao cliente; ausente, a frase segue como antes e a opção do menu não existe. */
  readonly nfeXml?: GroupNfeXmlFlow
  /** `isOccurrenceRequest` ausente (testes): só a palavra "ocorrência" abre a ocorrência pela frase. */
  readonly occurrence: GroupRequestFlow & {
    isOccurrenceRequest?(turn: GroupFlowTurn): Promise<boolean>
  }
  /** Spec 299 RF14: o passo do lembrete da parada; ausente, a resposta a ele não é atendida. */
  readonly reminder?: GroupReminderFlow
  /** "Não entreguei"; ausente, o texto segue para o fluxo de ocorrência como antes. */
  readonly return?: ReturnType<typeof createGroupReturnFlow>
  readonly stop: ReturnType<typeof createGroupStopFlow>
  /** Spec 294 RF21: "encerrar a rota" do atendente; ausente, o texto segue como antes. */
  readonly tripClose?: ReturnType<typeof createGroupTripCloseFlow>
}): GroupRequestFlow {
  const prefixed =
    (prefix: string) =>
    (outcome: GroupFlowOutcome): GroupFlowOutcome =>
      outcome.kind === 'continue' ? { ...outcome, step: `${prefix}${outcome.step}` } : outcome
  // O menu de ações que o fluxo das paradas abre é do passo `journey.actions`, não `stop.`.
  const withStopPrefix = (outcome: GroupFlowOutcome): GroupFlowOutcome =>
    outcome.kind === 'continue' && outcome.step === JOURNEY_STEP.actions
      ? { ...outcome, step: `${GROUP_DRIVER_STEP.journeyPrefix}${outcome.step}` }
      : prefixed(GROUP_DRIVER_STEP.stopPrefix)(outcome)
  const withReturnPrefix = prefixed(GROUP_DRIVER_STEP.returnPrefix)
  const returnFlow = flows.return
  const withDeliveryPrefix = prefixed(GROUP_DRIVER_STEP.deliveryPrefix)
  const { delivery, tripClose } = flows
  const withClosePrefix = prefixed(GROUP_DRIVER_STEP.closePrefix)
  const { correctionLetter, nfeXml } = flows
  const withCorrectionLetterPrefix = prefixed(GROUP_DRIVER_STEP.correctionLetterPrefix)
  const withNfeXmlPrefix = prefixed(GROUP_DRIVER_STEP.nfeXmlPrefix)
  /** Spec 294 RF8–RF10: a baixa que fechou a parada oferece a próxima rota no mesmo pedido (RNF1). */
  async function settleDelivery(
    turn: GroupFlowTurn,
    outcome: GroupFlowOutcome,
  ): Promise<GroupFlowOutcome> {
    if (outcome.kind !== 'done' || outcome.routeContinuation === undefined) return outcome
    const { nextStop, tripCompleted } =
      outcome.routeContinuation satisfies WhatsAppRouteContinuation
    if (tripCompleted) {
      return {
        kind: 'done',
        replies: [...outcome.replies, await flows.stop.routeCompletedText(turn)],
      }
    }
    if (nextStop === null) return { kind: 'done', replies: outcome.replies, withoutFarewell: true }
    const asks = canAskRouteOffer({
      hasOpenCollection: delivery === undefined ? false : await delivery.hasOpen(turn),
      hasOpenStopChoice: false,
      hasPendingAudio: false,
      hasPendingPrompt: false,
    })
    const offer = await flows.stop.nextRouteOffer(turn, { asks, stop: nextStop })
    if (!asks || offer.actions.length === 0) {
      return { kind: 'done', replies: [...outcome.replies, offer.text], withoutFarewell: true }
    }
    return {
      kind: 'continue',
      replies: [...outcome.replies, offer.text],
      state: { journeyActions: offer.actions },
      step: `${GROUP_DRIVER_STEP.journeyPrefix}${JOURNEY_STEP.actions}`,
    }
  }

  /** O número (ou o nome) escolhido no menu de ações vai ao fluxo dono daquela ação. */
  async function runJourneyAction(
    turn: GroupFlowTurn,
    action: JourneyAction,
  ): Promise<GroupFlowOutcome> {
    switch (action.kind) {
      case JOURNEY_ACTION.deliver:
        if (delivery === undefined) {
          return {
            kind: 'done',
            replies: [JOURNEY_TEXT.sendCanhoto(action.documentNumber)],
            withoutFarewell: true,
          }
        }
        return settleDelivery(
          turn,
          withDeliveryPrefix(await delivery.begin(turn, [action.documentNumber])),
        )
      case JOURNEY_ACTION.return:
        if (returnFlow === undefined)
          return flows.occurrence.start({ ...turn, text: action.documentNumber })
        return settleDelivery(
          turn,
          withReturnPrefix(await returnFlow.begin(turn, { numbers: [action.documentNumber] })),
        )
      case JOURNEY_ACTION.occurrence:
        return flows.occurrence.start({ ...turn, text: action.documentNumber })
      case JOURNEY_ACTION.arrive:
        return withStopPrefix(
          await flows.stop.begin(
            turn,
            WHATSAPP_DRIVER_STOP_COMMAND.arrive,
            action.documentNumber === undefined ? [] : [action.documentNumber],
          ),
        )
      case JOURNEY_ACTION.depart:
        return withStopPrefix(
          await flows.stop.departStop(turn, {
            documentNumber: action.documentNumber,
            stopId: action.stopId,
          }),
        )
      case JOURNEY_ACTION.departAnyway:
        return withStopPrefix(await flows.stop.chooseDeparture(turn, { confirmOutOfOrder: true }))
      case JOURNEY_ACTION.chooseDeparture:
        return withStopPrefix(await flows.stop.chooseDeparture(turn))
      case JOURNEY_ACTION.none:
        return {
          kind: 'done',
          replies: [`${JOURNEY_TEXT.nothingRecorded}\n${await flows.stop.nextStepText(turn)}`],
        }
    }
  }

  async function answerJourney(turn: GroupFlowTurn): Promise<GroupFlowOutcome> {
    const actions = readJourneyActions(
      (turn.request.state as { readonly journeyActions?: unknown }).journeyActions,
    )
    // Comando digitado ("entreguei 456", "saí") com o menu aberto é um pedido novo, nunca a nota do menu.
    if (isDriverCommand(turn.text)) return flow.start(turn)
    const action = pickJourneyAction(actions, turn.text)
    if (action === undefined) {
      return {
        kind: 'not_understood',
        prompt: describeJourneyOptions(actions),
        reason: JOURNEY_TEXT.choiceNotUnderstood,
      }
    }
    return runJourneyAction(turn, action)
  }

  /** Spec 299 RF11: as opções 1–3 do lembrete são os mesmos fluxos de "cheguei", "entreguei", "não entreguei" e ocorrência. */
  async function answerReminder(turn: GroupFlowTurn): Promise<GroupFlowOutcome> {
    const target = flows.reminder?.readTarget(turn)
    if (flows.reminder === undefined || target === undefined) return notUnderstoodMenu()
    // Comando digitado ("cheguei", "entreguei 17234") é um pedido novo, nunca a opção do lembrete.
    if (isDriverCommand(turn.text)) return flow.start(turn)
    const action = flows.reminder.pickAction(target, turn.text)
    if (action === undefined) return flows.reminder.notUnderstood(turn, target)
    if (action === REMINDER_ACTION.POSTPONE) return flows.reminder.postpone(turn, target)
    // A escolha de outra parada não depende da nota da parada suposta.
    if (action === REMINDER_ACTION.CHOOSE_STOP) {
      return runJourneyAction(turn, { kind: JOURNEY_ACTION.chooseDeparture })
    }
    const documentNumber = await flows.reminder.readNoteNumber(turn, target)
    if (action === REMINDER_ACTION.DEPARTED) {
      return runJourneyAction(turn, {
        kind: JOURNEY_ACTION.depart,
        stopId: target.tripStopId,
        ...(documentNumber === undefined ? {} : { documentNumber }),
      })
    }
    if (action === REMINDER_ACTION.ARRIVED) {
      return runJourneyAction(turn, {
        kind: JOURNEY_ACTION.arrive,
        stopId: target.tripStopId,
        ...(documentNumber === undefined ? {} : { documentNumber }),
      })
    }
    if (documentNumber === undefined) return runJourneyAction(turn, { kind: JOURNEY_ACTION.none })
    const kind = REMINDER_JOURNEY_KIND[action]
    return runJourneyAction(turn, { documentNumber, kind })
  }

  async function answerRouteOffer(turn: GroupFlowTurn): Promise<GroupFlowOutcome> {
    const stop = (turn.request.state as RouteOfferState).routeOffer
    const choice = interpretDriverChoice(turn.text)
    // O passo `route.offer` só atende pedido aberto antes do menu de ações: lá o "2" era "Agora não".
    if (stop === undefined || choice === DRIVER_CHOICE.second || choice === DRIVER_CHOICE.skip) {
      return { kind: 'done', replies: [ROUTE_OFFER_TEXT.declined] }
    }
    if (choice === DRIVER_CHOICE.first) {
      return withStopPrefix(await flows.stop.departStop(turn, stop))
    }
    return {
      kind: 'not_understood',
      prompt: ROUTE_OFFER_TEXT.options.join('\n'),
      reason: 'responda 1 para iniciar a rota ou 2 para agora não',
    }
  }

  /** Sem a entrega ou a devolução montada (ex.: testes), a opção não aparece em vez de cair em ocorrência. */
  const menu = GROUP_DRIVER_MENU.filter(
    (item) =>
      (item.kind !== 'deliver' || delivery !== undefined) &&
      (item.kind !== 'return' || returnFlow !== undefined),
  )
  /** Spec 308 D2.4: quem tem envio de XML liberado ganha a última opção; os demais veem o menu de sempre. */
  const menuFor = (
    turn: Pick<GroupFlowTurn, 'canImportXml' | 'canLaunchExpenses'> & {
      readonly request?: Pick<GroupFlowTurn['request'], 'groupJid'>
    },
  ): readonly MenuItem[] => [
    ...menu,
    ...(turn.canImportXml === true ? [XML_MENU_ITEM] : []),
    ...(nfeXml === undefined ? [] : [NFE_XML_MENU_ITEM]),
    ...(correctionLetter === undefined ? [] : [CORRECTION_LETTER_MENU_ITEM]),
    ...(offersExpenses(turn) ? [EXPENSES_MENU_ITEM] : []),
  ]
  /** Contas é do chat direto (a conversa do grupo é da viagem e todos a leem), mesmo que a bandeira venha ligada. */
  function offersExpenses(turn: {
    readonly canLaunchExpenses?: boolean
    readonly request?: Pick<GroupFlowTurn['request'], 'groupJid'>
  }): boolean {
    return (
      turn.canLaunchExpenses === true &&
      flows.expenses !== undefined &&
      turn.request?.groupJid.endsWith('@s.whatsapp.net') === true
    )
  }

  async function choose(turn: GroupFlowTurn, item: MenuItem): Promise<GroupFlowOutcome> {
    if (item.kind === 'xml') {
      return { kind: 'done', replies: [GROUP_XML_ORIENTATION], withoutFarewell: true }
    }
    if (item.kind === 'nfe_xml') {
      if (nfeXml === undefined) return notUnderstoodMenu(turn)
      return withNfeXmlPrefix(await nfeXml.begin(turn, { documentNumber: null, resend: false }))
    }
    if (item.kind === 'correction_letter') {
      if (correctionLetter === undefined) return notUnderstoodMenu(turn)
      return withCorrectionLetterPrefix(await correctionLetter.begin(turn))
    }
    if (item.kind === 'expenses') {
      // O assistente responde sozinho (a conversa de contas não é um pedido do grupo): este pedido só se fecha.
      await flows.expenses?.start({ companyId: turn.request.companyId, phone: turn.sender })
      return { kind: 'done', replies: [], withoutFarewell: true }
    }
    if (item.kind === 'occurrence') return flows.occurrence.start({ ...turn, text: '' })
    if (item.kind === 'return' && returnFlow !== undefined) {
      return settleDelivery(turn, withReturnPrefix(await returnFlow.begin(turn, { numbers: [] })))
    }
    if (item.kind === 'deliver' && delivery !== undefined) {
      return settleDelivery(turn, withDeliveryPrefix(await delivery.begin(turn, [])))
    }
    if (item.kind === 'return' || item.kind === 'deliver') {
      return flows.occurrence.start({ ...turn, text: '' })
    }
    return withStopPrefix(await flows.stop.begin(turn, item.event, []))
  }

  const inner = (turn: GroupFlowTurn, prefix: string): GroupFlowTurn => ({
    ...turn,
    request: { ...turn.request, step: turn.request.step.slice(prefix.length) },
  })
  const notUnderstoodMenu = (turn?: GroupFlowTurn): GroupFlowOutcome => ({
    kind: 'not_understood',
    prompt: formatOptions(turn === undefined ? menu : menuFor(turn)),
    reason: GROUP_DRIVER_TEXT.notUnderstoodReason,
  })

  /**
   * Com o menu aberto, só a frase que diz o que lançar vira pedido direto: comando da rota, número de nota ou
   * "ocorrência". Conversa solta ("acabei de chegar, já vou fazer aqui") abria a ocorrência e o número digitado
   * em seguida para o menu escolhia uma nota.
   */
  function isDirectRequest(text: string): boolean {
    if (isDriverCommand(text) || /\d/u.test(text)) return true
    if (tripClose?.matches(text) === true) return true
    if ((flows.boletoResend?.interpret(text) ?? null) !== null) return true
    if ((nfeXml?.interpret(text) ?? null) !== null) return true
    return normalizeDriverCommandText(text)
      .split(' ')
      .some((word) => isWordOf(word, OCCURRENCE_REQUEST_WORDS))
  }

  function asksOccurrence(turn: GroupFlowTurn): Promise<boolean> {
    if (flows.occurrence.isOccurrenceRequest !== undefined) {
      return flows.occurrence.isOccurrenceRequest(turn)
    }
    return Promise.resolve(
      normalizeDriverCommandText(turn.text)
        .split(' ')
        .some((word) => isWordOf(word, OCCURRENCE_REQUEST_WORDS)),
    )
  }

  const flow: GroupRequestFlow = {
    async answer(turn) {
      const { step } = turn.request
      // Quem fez a pergunta (o dono do passo) é quem responde; passo sem dono não é de ninguém.
      switch (ownerOfStep(step)) {
        case 'menu': {
          // Spec 349 T6: "xml ao cliente", ou o nome da opção com número da nota, é o envio ao cliente.
          const asked = nfeXml?.interpret(turn.text) ?? null
          if (
            nfeXml !== undefined &&
            asked !== null &&
            (asked.mentionsClient || asked.documentNumber !== null)
          ) {
            return withNfeXmlPrefix(await nfeXml.begin(turn, asked))
          }
          // Spec 308 D2.4: "xml"/"enviar xml" pelo nome; sem a permissão a opção não existe.
          if (turn.canImportXml === true && isXmlOption(turn.text)) {
            return choose(turn, XML_MENU_ITEM)
          }
          if (nfeXml !== undefined && isXmlOption(turn.text)) {
            return choose(turn, NFE_XML_MENU_ITEM)
          }
          if (correctionLetter?.interpret(turn.text) === true) {
            return choose(turn, CORRECTION_LETTER_MENU_ITEM)
          }
          if (offersExpenses(turn) && isExpensesOption(turn.text)) {
            return choose(turn, EXPENSES_MENU_ITEM)
          }
          // Spec 292 T9: a frase inteira no lugar da opção ("ocorrência, prorrogação do boleto da nota
          // 899877", por texto ou pelo áudio confirmado) vale como o pedido direto, com nota e tipo.
          if (isFreeSentence(turn.text)) {
            if (!isDirectRequest(turn.text)) return notUnderstoodMenu(turn)
            const started = await flow.start(turn)
            // A frase que o próprio menu mandaria abrir de novo conta como tentativa, não reabre o menu.
            return isMenuReopened(started) ? notUnderstoodMenu(turn) : started
          }
          const item = pickMenuItem(menuFor(turn), turn.text)
          return item === undefined ? notUnderstoodMenu(turn) : choose(turn, item)
        }
        case 'delivery': {
          if (delivery === undefined) return notUnderstoodMenu(turn)
          const answered = await delivery.answer(inner(turn, GROUP_DRIVER_STEP.deliveryPrefix))
          return settleDelivery(turn, withDeliveryPrefix(answered))
        }
        case 'route':
          return answerRouteOffer(turn)
        case 'journey':
          return answerJourney(turn)
        case 'reminder':
          return answerReminder(turn)
        case 'return': {
          if (returnFlow === undefined) return notUnderstoodMenu(turn)
          const answered = await returnFlow.answer(inner(turn, GROUP_DRIVER_STEP.returnPrefix))
          return settleDelivery(turn, withReturnPrefix(answered))
        }
        case 'nfeXml':
          if (nfeXml === undefined) return notUnderstoodMenu(turn)
          return withNfeXmlPrefix(await nfeXml.answer(inner(turn, GROUP_DRIVER_STEP.nfeXmlPrefix)))
        case 'correctionLetter':
          if (correctionLetter === undefined) return notUnderstoodMenu(turn)
          return withCorrectionLetterPrefix(
            await correctionLetter.answer(inner(turn, GROUP_DRIVER_STEP.correctionLetterPrefix)),
          )
        case 'close':
          if (tripClose === undefined) return notUnderstoodMenu(turn)
          return withClosePrefix(await tripClose.answer(inner(turn, GROUP_DRIVER_STEP.closePrefix)))
        case 'stop':
          return withStopPrefix(await flows.stop.answer(inner(turn, GROUP_DRIVER_STEP.stopPrefix)))
        case 'occurrence':
          // "cheguei", "entreguei 22949" na escolha da nota ou do tipo é um pedido novo, nunca a resposta dela.
          if (OCCURRENCE_CHOICE_STEPS.has(step) && isDriverCommand(turn.text))
            return flow.start(turn)
          return flows.occurrence.answer(turn)
        default:
          return notUnderstoodMenu(turn)
      }
    },

    initialStep: flows.occurrence.initialStep,

    /** "Cancelar" vai ao fluxo dono do passo; sem dono com cancelamento próprio, o pedido só fecha. */
    async cancel(turn) {
      if (ownerOfStep(turn.request.step) !== 'delivery' || delivery === undefined) return null
      const cancelled = await delivery.cancel?.(inner(turn, GROUP_DRIVER_STEP.deliveryPrefix))
      return cancelled === null || cancelled === undefined ? null : withDeliveryPrefix(cancelled)
    },

    locationReceived(turn) {
      // Spec 294 RF24: o pedido de localização do "saí"/"cheguei" é das paradas; a ocorrência tem o seu.
      switch (ownerOfStep(turn.request.step)) {
        case 'stop':
          return flows.stop.locationReceived(inner(turn, GROUP_DRIVER_STEP.stopPrefix))
        case 'occurrence':
          return flows.occurrence.locationReceived?.(turn) ?? null
        default:
          return null
      }
    },

    async start(turn) {
      if (turn.text === '') {
        return {
          kind: 'continue',
          replies: [menuOf(menuFor(turn))],
          state: {},
          step: GROUP_DRIVER_STEP.menu,
        }
      }
      if (tripClose?.matches(turn.text) === true) {
        return withClosePrefix(await tripClose.begin(turn))
      }
      // Spec 349 T6: "enviar xml 17234" ao cliente. Sem número nem "cliente", quem importa XML no 1:1 segue como antes
      // (o "enviar xml" dele é mandar os arquivos ao sistema, spec 308 D2.4).
      const xmlAsked = nfeXml?.interpret(turn.text) ?? null
      if (
        nfeXml !== undefined &&
        xmlAsked !== null &&
        (xmlAsked.mentionsClient || xmlAsked.documentNumber !== null || turn.canImportXml !== true)
      ) {
        return withNfeXmlPrefix(await nfeXml.begin(turn, xmlAsked))
      }
      const resend = flows.boletoResend?.interpret(turn.text) ?? null
      if (resend !== null && flows.boletoResend !== undefined) {
        return flows.boletoResend.run(turn, resend.documentNumber)
      }
      const command = interpretDriverStopCommand(turn.text)
      if (command !== null) {
        return withStopPrefix(await flows.stop.begin(turn, command.event, command.documentNumbers))
      }
      const typed = interpretWhatsAppDriverEventCommand(turn.text)
      if (typed?.kind === 'return' && returnFlow !== undefined) {
        const settled = await flows.stop.settledDocument(turn, typed.numbers)
        if (settled !== null) return withStopPrefix(settled)
        const begun = await returnFlow.begin(turn, { numbers: typed.numbers, reason: typed.reason })
        return settleDelivery(turn, withReturnPrefix(begun))
      }
      if (delivery !== undefined) {
        const event = typed
        if (event?.kind === 'deliver') {
          const settled = await flows.stop.settledDocument(turn, event.numbers)
          if (settled !== null) return withStopPrefix(settled)
          return settleDelivery(turn, withDeliveryPrefix(await delivery.begin(turn, event.numbers)))
        }
        if (event?.kind === 'too_many_documents') {
          return withDeliveryPrefix(await delivery.begin(turn, ['', '']))
        }
        // "@bot 1", "@bot pular": a resposta a uma entrega em preparo, depois que o pedido venceu.
        if (await delivery.awaitingText(turn)) {
          const answered = await delivery.reply(turn)
          if (answered.kind !== 'not_understood') {
            return settleDelivery(turn, withDeliveryPrefix(answered))
          }
        }
      }
      // Depois dos comandos da rota: "entreguei a nota 123, tem carta de correção" é entrega, não pedido da carta.
      if (correctionLetter?.interpret(turn.text) === true) {
        return withCorrectionLetterPrefix(await correctionLetter.begin(turn))
      }
      // A frase sem comando só abre a ocorrência quando pede ocorrência (a palavra ou o nome do tipo); o resto
      // ("iniciar", "parada 3", "chegou 22949") abre o menu com todas as opções, no grupo e no privado.
      if (await asksOccurrence(turn)) return flows.occurrence.start(turn)
      return {
        kind: 'continue',
        replies: [menuOf(menuFor(turn))],
        state: {},
        step: GROUP_DRIVER_STEP.menu,
      }
    },
  }
  return flow
}

/** "saí", "cheguei 17234", "entreguei 456", "não entreguei": um comando da rota, não a resposta do menu. */
function isDriverCommand(text: string): boolean {
  return (
    interpretDriverStopCommand(text) !== null ||
    interpretWhatsAppDriverEventCommand(text) !== undefined
  )
}

/** "conta", "lançar conta", "contas": o nome da opção de contas do chat direto. */
function isExpensesOption(text: string): boolean {
  const words = normalizeDriverCommandText(text)
    .split(' ')
    .filter((word) => word !== '')
  return (words.includes('conta') || words.includes('contas')) && words.length <= 3
}

/** "xml", "enviar xml", "enviar xml das notas": o nome da opção de XML do chat direto. */
function isXmlOption(text: string): boolean {
  const words = normalizeDriverCommandText(text)
    .split(' ')
    .filter((word) => word !== '')
  return words.includes('xml') && words.length <= 5
}

/** Duas palavras ou mais com letras: uma frase, não o número ou o nome curto de uma opção. */
function isFreeSentence(text: string): boolean {
  const words = normalizeDriverCommandText(text)
    .split(' ')
    .filter((word) => /[a-z]/u.test(word))
  return words.length >= 2
}

/** Os passos da ocorrência que esperam escolher a nota ou o tipo: um comando ali é pedido novo. */
const OCCURRENCE_CHOICE_STEPS: ReadonlySet<string> = new Set([
  GROUP_OCCURRENCE_STEP.document,
  GROUP_OCCURRENCE_STEP.type,
])

function isMenuReopened(outcome: GroupFlowOutcome): boolean {
  return outcome.kind === 'continue' && outcome.step === GROUP_DRIVER_STEP.menu
}

/** O número da opção, ou o nome dela ("cheguei", "entreguei", "ocorrência"). */
function pickMenuItem(menu: readonly MenuItem[], text: string): MenuItem | undefined {
  const normalized = normalizeDriverCommandText(text)
  if (/^\d{1,2}$/u.test(normalized)) return menu[Number(normalized) - 1]
  const command = interpretDriverStopCommand(text)
  if (command !== null) {
    return menu.find((item) => item.kind === 'stop' && item.event === command.event)
  }
  if (normalized.startsWith('entreg')) return menu.find((item) => item.kind === 'deliver')
  if (normalized.startsWith('nao entreg')) return menu.find((item) => item.kind === 'return')
  return isWordOf(normalized, OCCURRENCE_REQUEST_WORDS)
    ? menu.find((item) => item.kind === 'occurrence')
    : undefined
}
