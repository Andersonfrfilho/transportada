/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 352: a nota do motorista também GANHA — entrega pelo app, parada na ordem e foto pontual com posição; no
 * WhatsApp só a foto pontual com posição, por um valor menor. `clamp(0, 100, 100 − penalidades + ganhos)`.
 */
import { describe, expect, test } from 'bun:test'

import {
  computeDriverScore,
  DRIVER_GAIN_KIND,
  type DriverScoreDelivery,
  type DriverScoreSettings,
} from '../../src/fleet/domain/driver-score.policy.js'
import { MILLISECONDS_PER_HOUR } from '../../src/shared/time.constant.js'

const NOW = new Date('2026-12-02T12:00:00.000Z')
const SETTINGS: DriverScoreSettings = {
  appDeliveryBonusPoints: 1,
  latePenaltyPoints: 5,
  missingAfterHours: 24,
  missingPenaltyPoints: 10,
  orderedFlowBonusPoints: 1,
  punctualPhotoBonusPoints: 1,
  whatsappPunctualPhotoBonusPoints: 1,
}

function buildDelivery(overrides: Partial<DriverScoreDelivery> = {}): DriverScoreDelivery {
  return {
    channel: 'driver_app',
    deliveredAt: new Date(NOW.getTime() - 2 * MILLISECONDS_PER_HOUR),
    documentNumber: '3520',
    hasPhotoPosition: true,
    isFlowInOrder: true,
    photoMode: 'required',
    photoPunctuality: 'on_time',
    tripDocumentId: 'doc-352',
    ...overrides,
  }
}

function score(deliveries: readonly DriverScoreDelivery[], settings = SETTINGS) {
  return computeDriverScore({ deliveries, now: NOW, settings })
}

describe('ganhos da nota do motorista (spec 352)', () => {
  test('entrega do app, na ordem, com foto pontual e posição rende os três ganhos', () => {
    const result = score([buildDelivery()])

    expect(result.gains.map((gain) => gain.kind).sort()).toEqual([
      DRIVER_GAIN_KIND.appDelivery,
      DRIVER_GAIN_KIND.orderedFlow,
      DRIVER_GAIN_KIND.punctualPhoto,
    ])
    expect(result.gains.every((gain) => gain.documentNumber === '3520')).toBe(true)
  })

  test('a nota nunca passa de 100: o ganho só compensa penalidade', () => {
    expect(score([buildDelivery()]).score).toBe(100)
  })

  test('o ganho compensa a penalidade: 3 entregas boas cobrem uma foto atrasada (5 − 3 = 2)', () => {
    const late = buildDelivery({
      isFlowInOrder: false,
      photoPunctuality: 'late',
      tripDocumentId: 'doc-late',
    })
    const good = [1, 2].map((index) =>
      buildDelivery({
        isFlowInOrder: false,
        photoPunctuality: 'on_time',
        tripDocumentId: `doc-${index}`,
      }),
    )
    const result = score([late, ...good])

    expect(result.penalties).toHaveLength(1)
    expect(result.gains).toHaveLength(2 * 2 + 1)
    expect(result.score).toBe(100)
  })

  test('o piso é 0 mesmo com ganhos', () => {
    const missing = Array.from({ length: 20 }, (_, index) =>
      buildDelivery({
        deliveredAt: new Date(NOW.getTime() - 30 * MILLISECONDS_PER_HOUR),
        photoPunctuality: undefined,
        tripDocumentId: `doc-missing-${index}`,
      }),
    )

    expect(score(missing).score).toBe(0)
  })

  test('fora de ordem (etapa marcada junto) perde só o ganho de ordem', () => {
    const kinds = score([buildDelivery({ isFlowInOrder: false })]).gains.map((gain) => gain.kind)

    expect(kinds).not.toContain(DRIVER_GAIN_KIND.orderedFlow)
    expect(kinds).toContain(DRIVER_GAIN_KIND.appDelivery)
    expect(kinds).toContain(DRIVER_GAIN_KIND.punctualPhoto)
  })

  test('foto pontual sem posição própria não rende o bônus de foto', () => {
    const kinds = score([buildDelivery({ hasPhotoPosition: false })]).gains.map((gain) => gain.kind)

    expect(kinds).not.toContain(DRIVER_GAIN_KIND.punctualPhoto)
  })

  test.each(['late', 'away', 'late_and_away'] as const)(
    'foto %s não rende o bônus de foto',
    (photoPunctuality) => {
      const kinds = score([buildDelivery({ photoPunctuality })]).gains.map((gain) => gain.kind)

      expect(kinds).not.toContain(DRIVER_GAIN_KIND.punctualPhoto)
    },
  )

  test('WhatsApp rende só o bônus de foto pontual com posição, e nunca penaliza', () => {
    const whatsapp = buildDelivery({ channel: 'whatsapp', tripDocumentId: 'doc-whatsapp' })
    const lateWhatsapp = buildDelivery({
      channel: 'whatsapp',
      photoPunctuality: 'late',
      tripDocumentId: 'doc-whatsapp-late',
    })
    const appDelivery = buildDelivery({ isFlowInOrder: false, tripDocumentId: 'doc-app' })
    const result = score([whatsapp, lateWhatsapp, appDelivery])

    expect(result.penalties).toEqual([])
    const whatsappKinds = result.gains
      .filter((gain) => gain.tripDocumentId.startsWith('doc-whatsapp'))
      .map((gain) => [gain.tripDocumentId, gain.kind])
    expect(whatsappKinds).toEqual([['doc-whatsapp', DRIVER_GAIN_KIND.whatsappPunctualPhoto]])
  })

  test('o máximo do WhatsApp (1) é menor que o do app (3) com os padrões', () => {
    const app = score([buildDelivery()]).gains.reduce((sum, gain) => sum + gain.points, 0)
    const whatsappOnly = computeDriverScore({
      deliveries: [buildDelivery({ channel: 'whatsapp' }), buildDelivery()],
      now: NOW,
      settings: SETTINGS,
    }).gains.filter((gain) => gain.kind === DRIVER_GAIN_KIND.whatsappPunctualPhoto)

    expect(app).toBe(3)
    expect(whatsappOnly.reduce((sum, gain) => sum + gain.points, 0)).toBe(1)
  })

  test('sem entrega do app a nota segue null (o WhatsApp não cria nota)', () => {
    expect(score([buildDelivery({ channel: 'whatsapp' })])).toEqual({
      gains: [],
      penalties: [],
      score: null,
    })
  })

  test('ganho de valor 0 não aparece no detalhamento', () => {
    const result = score([buildDelivery()], { ...SETTINGS, orderedFlowBonusPoints: 0 })

    expect(result.gains.map((gain) => gain.kind)).not.toContain(DRIVER_GAIN_KIND.orderedFlow)
  })

  test('os valores vêm da configuração da empresa', () => {
    const late = buildDelivery({ photoPunctuality: 'late', tripDocumentId: 'doc-late' })
    const result = score([late], {
      ...SETTINGS,
      appDeliveryBonusPoints: 4,
      latePenaltyPoints: 20,
      orderedFlowBonusPoints: 3,
    })

    expect(result.score).toBe(100 - 20 + 4 + 3)
  })

  test('entrega com foto não obrigatória, fora da janela ou antes da ativação não rende ganho', () => {
    const optional = buildDelivery({ photoMode: 'optional' })
    const old = buildDelivery({
      deliveredAt: new Date(NOW.getTime() - 91 * 24 * MILLISECONDS_PER_HOUR),
    })

    expect(score([optional, old])).toEqual({ gains: [], penalties: [], score: null })
    expect(
      computeDriverScore({
        deliveries: [buildDelivery()],
        effectiveSince: NOW,
        now: NOW,
        settings: SETTINGS,
      }),
    ).toEqual({ gains: [], penalties: [], score: null })
  })

  test('ganhos vêm da entrega mais recente para a mais antiga', () => {
    const older = buildDelivery({
      deliveredAt: new Date(NOW.getTime() - 48 * MILLISECONDS_PER_HOUR),
      tripDocumentId: 'older',
    })
    const newer = buildDelivery({ tripDocumentId: 'newer' })
    const ids = score([older, newer]).gains.map((gain) => gain.tripDocumentId)

    expect(ids[0]).toBe('newer')
    expect(ids.at(-1)).toBe('older')
  })
})
