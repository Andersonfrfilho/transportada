/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 351 (revoga a D4c da 234): entrega sem posição não permite medir distância — a foto com
 * posição só é julgada pelo horário (`on_time`/`late`), seja qual for o canal ou o relógio. Foto sem
 * posição continua `away`: desligar o GPS do aparelho não livra o motorista.
 */
import { describe, expect, test } from 'bun:test'

import {
  classifyProofPunctuality,
  type ClassifyProofPunctualityParams,
  type ProofPosition,
} from '../../src/trips/domain/delivery-proof-punctuality.policy.js'
import { DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS } from '../../src/trips/domain/delivery-proof-settings.policy.js'
import { MILLISECONDS_PER_HOUR, MILLISECONDS_PER_MINUTE } from '../../src/shared/time.constant.js'

const DELIVERED_AT = new Date('2026-10-03T10:00:00.000Z')
const DELIVERY_EVENT_POSITION = { latitude: '-23.550520', longitude: '-46.633308' }
const PHOTO_AT_DELIVERY_PLACE: ProofPosition = { accuracyMeters: 10, ...DELIVERY_EVENT_POSITION }

function afterDelivery(milliseconds: number): Date {
  return new Date(DELIVERED_AT.getTime() + milliseconds)
}

const THIRTY_MINUTES_LATER = afterDelivery(30 * MILLISECONDS_PER_MINUTE)
const SIXTY_ONE_MINUTES_LATER = afterDelivery(61 * MILLISECONDS_PER_MINUTE)

/** Foto tirada na hora, no lugar, recebida 30 min depois — pontual se nada mais pesar. */
function classify(
  overrides: Partial<ClassifyProofPunctualityParams>,
): ReturnType<typeof classifyProofPunctuality> {
  const params: ClassifyProofPunctualityParams = {
    capturedAt: DELIVERED_AT,
    deliveredAt: DELIVERED_AT,
    deliveryEventPosition: DELIVERY_EVENT_POSITION,
    missingAfterHours: DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS.missingAfterHours,
    photoMode: 'required',
    photoPosition: PHOTO_AT_DELIVERY_PLACE,
    proofRadiusMeters: DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS.proofRadiusMeters,
    proofWindowMinutes: DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS.proofWindowMinutes,
    receivedAt: THIRTY_MINUTES_LATER,
    ...overrides,
  }
  return classifyProofPunctuality(params)
}

describe('foto com posição e entrega sem posição: a distância não se mede, só o horário (spec 351)', () => {
  test('foto no prazo: on_time', () => {
    expect(classify({ deliveryEventPosition: undefined })).toBe('on_time')
  })

  test('foto fora da janela: late, sem away', () => {
    const result = classify({
      capturedAt: SIXTY_ONE_MINUTES_LATER,
      deliveryEventPosition: undefined,
      receivedAt: SIXTY_ONE_MINUTES_LATER,
    })

    expect(result).toBe('late')
  })

  test('relógio corrigido, recebida 30 min depois: on_time', () => {
    expect(classify({ deliveryEventPosition: undefined, hasCorrectedClock: true })).toBe('on_time')
  })

  test('relógio corrigido, recebida 61 min depois: late (vale o recebimento)', () => {
    const result = classify({
      deliveryEventPosition: undefined,
      hasCorrectedClock: true,
      receivedAt: SIXTY_ONE_MINUTES_LATER,
    })

    expect(result).toBe('late')
  })

  test('recebida 30 h depois: late', () => {
    const result = classify({
      deliveryEventPosition: undefined,
      receivedAt: afterDelivery(30 * MILLISECONDS_PER_HOUR),
    })

    expect(result).toBe('late')
  })
})

describe('o que continua pesando como away', () => {
  test('foto sem posição, com ou sem posição na entrega: away', () => {
    expect(classify({ photoPosition: undefined })).toBe('away')
    expect(classify({ deliveryEventPosition: undefined, photoPosition: undefined })).toBe('away')
  })

  test('foto sem posição fora da janela: late_and_away', () => {
    const result = classify({
      capturedAt: SIXTY_ONE_MINUTES_LATER,
      deliveryEventPosition: undefined,
      photoPosition: undefined,
      receivedAt: SIXTY_ONE_MINUTES_LATER,
    })

    expect(result).toBe('late_and_away')
  })

  test('as duas posições, foto longe da entrega: away', () => {
    const result = classify({ photoPosition: { latitude: '-23.650520', longitude: '-46.633308' } })

    expect(result).toBe('away')
  })

  test('as duas posições, foto no raio: on_time', () => {
    expect(classify({})).toBe('on_time')
  })
})

describe('o que não muda', () => {
  /** Spec 205 D2: o registro tardio decide antes da distância — `late`, nunca `late_and_away`. */
  test('lateRegistration continua late', () => {
    expect(classify({ deliveryEventPosition: undefined, lateRegistration: true })).toBe('late')
    expect(classify({ lateRegistration: true, photoPosition: undefined })).toBe('late')
  })

  test('modo da foto diferente de required continua not_required', () => {
    for (const photoMode of ['optional', 'off'] as const) {
      expect(classify({ deliveryEventPosition: undefined, photoMode })).toBe('not_required')
    }
  })
})
