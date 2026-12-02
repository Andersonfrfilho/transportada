/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * ADR-0070 §5-6, spec 159 RF8-RF9: a nota do motorista é derivada na leitura, nunca em cron. Regra
 * pura, sem I/O — quem busca as entregas dos últimos 90 dias é o repositório
 * (`DrizzleDriverScoreRepository`).
 */
import { MILLISECONDS_PER_DAY, MILLISECONDS_PER_HOUR } from '../../shared/time.constant.js'
import { REQUIRED_PROOF_FIELD_MODE } from '../../trips/domain/delivery-event.constant.js'
import { TRIP_FIELD_CHANNELS } from '../../trips/domain/trip-field-channel.constant.js'
import {
  PROOF_PUNCTUALITY,
  type ProofPunctuality,
} from '../../trips/domain/delivery-proof-punctuality.policy.js'

/** ADR-0070 §5: penalidade vigente por 90 dias, fixo — não é parâmetro de empresa. */
export const DRIVER_SCORE_WINDOW_DAYS = 90

/** ADR-0070 §5: a nota nunca passa disso, mesmo sem nenhuma penalidade. */
export const DRIVER_SCORE_MAXIMUM = 100

/** RF8: qualquer foto fora da regra pesa `latePenaltyPoints`, uma vez por entrega. */
const OUT_OF_RULE_PUNCTUALITIES: ReadonlySet<ProofPunctuality> = new Set([
  PROOF_PUNCTUALITY.late,
  PROOF_PUNCTUALITY.away,
  PROOF_PUNCTUALITY.lateAndAway,
])

export const DRIVER_PENALTY_REASON = {
  lateProof: 'late_proof',
  missingProof: 'missing_proof',
} as const

export type DriverPenaltyReason = (typeof DRIVER_PENALTY_REASON)[keyof typeof DRIVER_PENALTY_REASON]

export const DRIVER_GAIN_KIND = {
  appDelivery: 'app_delivery',
  orderedFlow: 'ordered_flow',
  punctualPhoto: 'punctual_photo',
  whatsappPunctualPhoto: 'whatsapp_punctual_photo',
} as const

export type DriverGainKind = (typeof DRIVER_GAIN_KIND)[keyof typeof DRIVER_GAIN_KIND]

/** Canais que pontuam: o app penaliza e ganha, o WhatsApp só ganha (spec 352). */
export type DriverScoreChannel =
  | typeof TRIP_FIELD_CHANNELS.driverApp
  | typeof TRIP_FIELD_CHANNELS.whatsapp

export type DriverScoreSettings = {
  readonly latePenaltyPoints: number
  readonly missingPenaltyPoints: number
  readonly missingAfterHours: number
  readonly appDeliveryBonusPoints: number
  readonly orderedFlowBonusPoints: number
  readonly punctualPhotoBonusPoints: number
  readonly whatsappPunctualPhotoBonusPoints: number
}

/**
 * Uma entrega avaliável: `photoMode` é o modo **resolvido atual** (RF8, casos extremos) — mudar a
 * configuração depois da entrega muda a avaliação de ausência, nunca a pontualidade já gravada.
 * `photoPunctuality` é `undefined` quando a foto ainda não chegou.
 */
export type DriverScoreDelivery = {
  readonly tripDocumentId: string
  readonly documentNumber: string
  readonly deliveredAt: Date
  readonly photoMode: 'required' | 'optional' | 'off'
  readonly photoPunctuality: ProofPunctuality | undefined
  /** Spec 234 D5: quando o servidor recebeu a entrega — o prazo de "ausente" conta do mais tardio. */
  readonly deliveryReceivedAt?: Date | undefined
  /** Spec 352: o canal da última entrega da nota; ausente vale `driver_app` (a nota de antes só lia o app). */
  readonly channel?: DriverScoreChannel | undefined
  /** Spec 352: a foto da entrega tem posição própria — sem ela não há bônus de foto pontual. */
  readonly hasPhotoPosition?: boolean | undefined
  /** Spec 352 D3: a parada do app seguiu saída, chegada e baixa sem etapa marcada junto. */
  readonly isFlowInOrder?: boolean | undefined
}

export type DriverPenalty = {
  readonly tripDocumentId: string
  readonly documentNumber: string
  readonly deliveredAt: Date
  readonly expiresAt: Date
  readonly points: number
  readonly reason: DriverPenaltyReason
}

export type DriverGain = {
  readonly tripDocumentId: string
  readonly documentNumber: string
  readonly deliveredAt: Date
  readonly points: number
  readonly kind: DriverGainKind
}

export type ComputeDriverScoreParams = {
  readonly now: Date
  readonly settings: DriverScoreSettings
  readonly deliveries: readonly DriverScoreDelivery[]
  /**
   * Spec 159 T11 (decisão D1 do usuário, sem retroatividade): entrega anterior a este instante não
   * entra na nota — nem penaliza, nem tira a nota de `null`. Ausente, não há corte.
   */
  readonly effectiveSince?: Date
}

export type DriverScoreResult = {
  readonly score: number | null
  readonly penalties: readonly DriverPenalty[]
  readonly gains: readonly DriverGain[]
}

function isWithinWindow(deliveredAt: Date, now: Date): boolean {
  const windowMilliseconds = DRIVER_SCORE_WINDOW_DAYS * MILLISECONDS_PER_DAY
  return now.getTime() - deliveredAt.getTime() <= windowMilliseconds
}

/**
 * RF8: foto fora da regra tira `latePenaltyPoints` (late/away/late_and_away — uma penalidade por
 * entrega, nunca soma os dois motivos). Sem foto e dentro do prazo, nenhuma ainda: fica pendente.
 * `on_time`/`not_required` não penaliza — foto gravada quando não era exigida conta como pontual.
 */
function buildPenalty(
  delivery: DriverScoreDelivery,
  settings: DriverScoreSettings,
  now: Date,
): DriverPenalty | undefined {
  const expiresAt = new Date(
    delivery.deliveredAt.getTime() + DRIVER_SCORE_WINDOW_DAYS * MILLISECONDS_PER_DAY,
  )

  if (delivery.photoPunctuality === undefined) {
    const missingDeadlineStart = Math.max(
      delivery.deliveredAt.getTime(),
      (delivery.deliveryReceivedAt ?? delivery.deliveredAt).getTime(),
    )
    const hoursSinceDelivery = (now.getTime() - missingDeadlineStart) / MILLISECONDS_PER_HOUR
    if (hoursSinceDelivery <= settings.missingAfterHours) return undefined

    return {
      deliveredAt: delivery.deliveredAt,
      documentNumber: delivery.documentNumber,
      expiresAt,
      points: settings.missingPenaltyPoints,
      reason: DRIVER_PENALTY_REASON.missingProof,
      tripDocumentId: delivery.tripDocumentId,
    }
  }

  if (!OUT_OF_RULE_PUNCTUALITIES.has(delivery.photoPunctuality)) return undefined

  return {
    deliveredAt: delivery.deliveredAt,
    documentNumber: delivery.documentNumber,
    expiresAt,
    points: settings.latePenaltyPoints,
    reason: DRIVER_PENALTY_REASON.lateProof,
    tripDocumentId: delivery.tripDocumentId,
  }
}

function buildGain(
  delivery: DriverScoreDelivery,
  kind: DriverGainKind,
  points: number,
): DriverGain | undefined {
  if (points <= 0) return undefined

  return {
    deliveredAt: delivery.deliveredAt,
    documentNumber: delivery.documentNumber,
    kind,
    points,
    tripDocumentId: delivery.tripDocumentId,
  }
}

function isPunctualPhotoWithPosition(delivery: DriverScoreDelivery): boolean {
  return (
    delivery.photoPunctuality === PROOF_PUNCTUALITY.onTime && delivery.hasPhotoPosition === true
  )
}

/**
 * Spec 352 D2: o que a entrega rende. App: a própria entrega, a parada na ordem e a foto pontual com
 * posição. WhatsApp: só a foto pontual com posição, por um valor próprio (menor que o do app).
 */
function buildGains(
  delivery: DriverScoreDelivery,
  settings: DriverScoreSettings,
): readonly DriverGain[] {
  const isPunctualPhoto = isPunctualPhotoWithPosition(delivery)

  if (delivery.channel === TRIP_FIELD_CHANNELS.whatsapp) {
    const whatsappGain = isPunctualPhoto
      ? buildGain(
          delivery,
          DRIVER_GAIN_KIND.whatsappPunctualPhoto,
          settings.whatsappPunctualPhotoBonusPoints,
        )
      : undefined
    return whatsappGain === undefined ? [] : [whatsappGain]
  }

  const gains = [
    buildGain(delivery, DRIVER_GAIN_KIND.appDelivery, settings.appDeliveryBonusPoints),
    delivery.isFlowInOrder === true
      ? buildGain(delivery, DRIVER_GAIN_KIND.orderedFlow, settings.orderedFlowBonusPoints)
      : undefined,
    isPunctualPhoto
      ? buildGain(delivery, DRIVER_GAIN_KIND.punctualPhoto, settings.punctualPhotoBonusPoints)
      : undefined,
  ]

  return gains.filter((gain): gain is DriverGain => gain !== undefined)
}

function sumPoints(items: readonly { readonly points: number }[]): number {
  return items.reduce((sum, item) => sum + item.points, 0)
}

/**
 * RF8/RF9, spec 352: só entregas com `photoMode = 'required'` (atual), dentro dos 90 dias e desde a
 * ativação da nota (`effectiveSince`) contam. Penalidade é só do app (o WhatsApp não penaliza); ganho é
 * do app e do WhatsApp. Sem nenhuma entrega do app, a nota é `null` — sem histórico, não zero. Nota =
 * `clamp(0, 100, 100 − penalidades + ganhos)`; penalidades e ganhos vêm da mais recente para a mais antiga.
 */
export function computeDriverScore(params: ComputeDriverScoreParams): DriverScoreResult {
  const effectiveSince = params.effectiveSince?.getTime() ?? Number.NEGATIVE_INFINITY
  const evaluableDeliveries = params.deliveries.filter(
    (delivery) =>
      delivery.photoMode === REQUIRED_PROOF_FIELD_MODE &&
      isWithinWindow(delivery.deliveredAt, params.now) &&
      delivery.deliveredAt.getTime() >= effectiveSince,
  )
  const appDeliveries = evaluableDeliveries.filter(
    (delivery) =>
      (delivery.channel ?? TRIP_FIELD_CHANNELS.driverApp) === TRIP_FIELD_CHANNELS.driverApp,
  )

  if (appDeliveries.length === 0) return { gains: [], penalties: [], score: null }

  const penalties = appDeliveries
    .map((delivery) => buildPenalty(delivery, params.settings, params.now))
    .filter((penalty): penalty is DriverPenalty => penalty !== undefined)
    .sort((a, b) => b.deliveredAt.getTime() - a.deliveredAt.getTime())
  const gains = evaluableDeliveries
    .flatMap((delivery) => buildGains(delivery, params.settings))
    .sort((a, b) => b.deliveredAt.getTime() - a.deliveredAt.getTime())
  const rawScore = DRIVER_SCORE_MAXIMUM - sumPoints(penalties) + sumPoints(gains)
  const score = Math.min(DRIVER_SCORE_MAXIMUM, Math.max(0, rawScore))

  return { gains, penalties, score }
}
