/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'bun:test'

import trip from '../../src/modules/trip/locales/trip.locale.json'
import {
  DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS,
  DELIVERY_PROOF_PUNCTUALITY_FIELDS,
  DELIVERY_PROOF_PUNCTUALITY_RANGES,
  isCompanyDeliveryProofSettings,
  isDeliveryProofPunctualityValue,
  resolvePunctualityFieldValue,
} from '../../src/modules/trip/shared/deliveryProofSettings.service'

const PANEL = new URL(
  '../../src/modules/trip/components/TripDeliveryProofSettingsPanel.component.tsx',
  import.meta.url,
)

const PANEL_EXTRACTED_SOURCES = [
  new URL(
    '../../src/modules/trip/components/DeliveryProofPunctualityFields.component.tsx',
    import.meta.url,
  ),
  new URL('../../src/modules/trip/hooks/useDeliveryProofPunctualityDraft.hook.ts', import.meta.url),
]

const VALID_MODES = {
  cargo: 'off',
  cargoMinimumCount: 1,
  photo: 'required',
  receivedBy: 'optional',
  receiverDocument: 'off',
  receiverName: 'optional',
  signature: 'optional',
} as const

/**
 * Spec 156 T14, ADR-0069 §6: `canhotoOcrEnabled` entra na mesma verificação — a API sempre o
 * devolve junto dos cinco modos e dos cinco parâmetros de pontualidade.
 */
function validSettings(overrides: Partial<Record<string, number>> = {}) {
  return {
    ...VALID_MODES,
    ...DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS,
    canhotoOcrEnabled: false,
    ...overrides,
  }
}

/**
 * Spec 159 RF7, ADR-0070 §7: os cinco parâmetros da nota do motorista, junto do comprovante —
 * `proofWindowMinutes` (5-1440), `proofRadiusMeters` (50-5000), `latePenaltyPoints` (0-100),
 * `missingPenaltyPoints` (0-100), `missingAfterHours` (1-168).
 */
describe('os cinco parâmetros da nota do motorista no painel de comprovante (RF7)', () => {
  it('padrão de fábrica: 60 min, 300 m, 5 e 10 pontos, 24 h, e 1 ponto por ganho (spec 352)', () => {
    expect(DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS).toEqual({
      appDeliveryBonusPoints: 1,
      latePenaltyPoints: 5,
      missingAfterHours: 24,
      missingPenaltyPoints: 10,
      orderedFlowBonusPoints: 1,
      proofRadiusMeters: 300,
      proofWindowMinutes: 60,
      punctualPhotoBonusPoints: 1,
      whatsappPunctualPhotoBonusPoints: 1,
    })
  })

  it('as faixas batem com as da API (delivery-proof-settings.schema.ts)', () => {
    expect(DELIVERY_PROOF_PUNCTUALITY_RANGES).toEqual({
      appDeliveryBonusPoints: { max: 20, min: 0 },
      latePenaltyPoints: { max: 100, min: 0 },
      missingAfterHours: { max: 168, min: 1 },
      missingPenaltyPoints: { max: 100, min: 0 },
      orderedFlowBonusPoints: { max: 20, min: 0 },
      proofRadiusMeters: { max: 5000, min: 50 },
      proofWindowMinutes: { max: 1440, min: 5 },
      punctualPhotoBonusPoints: { max: 20, min: 0 },
      whatsappPunctualPhotoBonusPoints: { max: 20, min: 0 },
    })
  })

  it('valida dentro e fora da faixa, e recusa não inteiro', () => {
    expect(isDeliveryProofPunctualityValue('proofWindowMinutes', 60)).toBe(true)
    expect(isDeliveryProofPunctualityValue('proofWindowMinutes', 4)).toBe(false)
    expect(isDeliveryProofPunctualityValue('proofWindowMinutes', 1441)).toBe(false)
    expect(isDeliveryProofPunctualityValue('proofWindowMinutes', 60.5)).toBe(false)
  })

  it('a configuração da empresa exige os cinco modos, os cinco parâmetros e o interruptor', () => {
    expect(isCompanyDeliveryProofSettings(validSettings())).toBe(true)
    expect(isCompanyDeliveryProofSettings({ ...VALID_MODES })).toBe(false)
    expect(isCompanyDeliveryProofSettings(validSettings({ proofWindowMinutes: 4 }))).toBe(false)
    const withoutSwitch: Record<string, unknown> = { ...validSettings() }
    delete withoutSwitch.canhotoOcrEnabled
    expect(isCompanyDeliveryProofSettings(withoutSwitch)).toBe(false)
  })

  /** Spec 352: a API anterior não devolve os ganhos — o painel novo aceita a resposta e usa o padrão. */
  it('a resposta sem os quatro ganhos ainda vale; ganho fora da faixa de 0 a 20 não', () => {
    const { appDeliveryBonusPoints, ...withoutGains } = validSettings()
    expect(appDeliveryBonusPoints).toBe(1)
    expect(isCompanyDeliveryProofSettings(withoutGains)).toBe(true)
    expect(isCompanyDeliveryProofSettings(validSettings({ appDeliveryBonusPoints: 21 }))).toBe(
      false,
    )
    expect(isCompanyDeliveryProofSettings(validSettings({ orderedFlowBonusPoints: -1 }))).toBe(
      false,
    )
  })

  /**
   * Spec 159 (T11, item 7): `Number('')` é `0`, e `latePenaltyPoints`/`missingPenaltyPoints`
   * aceitam `0` como valor válido — o campo vazio não pode virar "zero pontos" silenciosamente.
   */
  it('campo vazio nunca vira 0 silencioso — fica inválido até alguém digitar', () => {
    expect(Number.isNaN(resolvePunctualityFieldValue({ draftValue: '', fallback: 5 }))).toBe(true)
    expect(
      isDeliveryProofPunctualityValue(
        'latePenaltyPoints',
        resolvePunctualityFieldValue({ draftValue: '', fallback: 5 }),
      ),
    ).toBe(false)
  })

  it('campo não tocado usa o valor gravado; texto não numérico também fica inválido', () => {
    expect(resolvePunctualityFieldValue({ draftValue: undefined, fallback: 5 })).toBe(5)
    expect(Number.isNaN(resolvePunctualityFieldValue({ draftValue: 'abc', fallback: 5 }))).toBe(
      true,
    )
    expect(resolvePunctualityFieldValue({ draftValue: '7', fallback: 5 })).toBe(7)
  })

  it('o painel tem um campo por parâmetro, com rótulo no locale', () => {
    const panel = [PANEL, ...PANEL_EXTRACTED_SOURCES]
      .map((source) => readFileSync(source, 'utf8'))
      .join('\n')
    expect(panel).toInclude('resolvePunctualityFieldValue')
    expect(panel).toInclude('DELIVERY_PROOF_PUNCTUALITY_FIELDS')
    for (const field of DELIVERY_PROOF_PUNCTUALITY_FIELDS) {
      expect(trip.deliveryProofSettings.punctuality[field]).toBeString()
    }
  })
})
