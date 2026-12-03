/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import { computeHiddenPortalTabs } from '../../src/modules/shared/hiddenPortalTabs.policy'
import type { PortalFeatures } from '../../src/modules/shared/recommendation.types'
import { toPortalFeatures } from '../../src/modules/recommendations/recommendation.validation'

const FEATURES: PortalFeatures = {
  assistantEnabled: false,
  coverageCitiesEnabled: false,
  inactiveRecipientDays: 30,
  pickupsEnabled: true,
  recommendationsEnabled: true,
}

describe('a aba Coletas segue a chave da contratante (spec 354 RF-B6)', () => {
  test('com pickupsEnabled ligado a aba aparece, mesmo sem nenhum pedido ainda', () => {
    const hidden = computeHiddenPortalTabs({ chargeBatchCount: 1, features: FEATURES })

    expect(hidden.has('pickups')).toBe(false)
  })

  test('com pickupsEnabled desligado a aba some, mesmo para quem já pediu coleta', () => {
    const hidden = computeHiddenPortalTabs({
      chargeBatchCount: 1,
      features: { ...FEATURES, pickupsEnabled: false },
    })

    expect(hidden.has('pickups')).toBe(true)
  })

  test('sem a leitura das chaves (carregando ou falha) a aba fica oculta', () => {
    expect(
      computeHiddenPortalTabs({ chargeBatchCount: 1, features: undefined }).has('pickups'),
    ).toBe(true)
  })

  test('a chave de Coletas não mexe nas outras abas', () => {
    const hidden = computeHiddenPortalTabs({
      chargeBatchCount: 0,
      features: { ...FEATURES, pickupsEnabled: false },
    })

    expect([...hidden].sort()).toEqual(['charges', 'pickups'])
  })

  test('a resposta da API vale desligado quando ausente ou malformada', () => {
    expect(toPortalFeatures({ data: {} }).pickupsEnabled).toBe(false)
    expect(toPortalFeatures({ data: { pickupsEnabled: 'true' } }).pickupsEnabled).toBe(false)
    expect(toPortalFeatures({ data: { pickupsEnabled: true } }).pickupsEnabled).toBe(true)
  })

  /** Chamar a rota de coletas só para decidir a aba daria 403 em toda conta desligada. */
  test('o portal não consulta a lista de coletas para decidir a aba', () => {
    const main = readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8')

    expect(main).not.toContain('usePickupRequests')
    expect(main).toContain('computeHiddenPortalTabs')
  })
})
