/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'bun:test'

import { summarizeGainsByKind } from '@/modules/fleet/shared/driverGainSummary.service'
import { DRIVER_GAIN_KINDS } from '@/modules/fleet/shared/fleet.types'
import { createFleetResponseAdapters } from '@/modules/fleet/shared/fleetResponse.validation'

import fleetLocale from '../../src/modules/fleet/locales/fleet.locale.json'
import fleetLocaleEnglish from '../../src/modules/fleet/locales/fleet.en.locale.json'

const GAIN = {
  deliveredAt: '2026-12-01T12:00:00.000Z',
  documentNumber: '3520',
  kind: 'ordered_flow',
  points: 1,
  tripDocumentId: 'doc-1',
} as const

describe('a ficha do motorista mostra os ganhos da nota (spec 352)', () => {
  it('totaliza por tipo, somando os pontos', () => {
    const gains = [
      GAIN,
      { ...GAIN, tripDocumentId: 'doc-2' },
      { ...GAIN, kind: 'app_delivery', points: 2, tripDocumentId: 'doc-3' },
    ] as const

    expect(
      summarizeGainsByKind(gains).map((total) => [total.kind, total.count, total.points]),
    ).toEqual([
      ['ordered_flow', 2, 2],
      ['app_delivery', 1, 2],
    ])
  })

  it('todo tipo de ganho tem rótulo em pt-BR e em inglês', () => {
    for (const kind of DRIVER_GAIN_KINDS) {
      expect(fleetLocale.gainKind[kind]).toBeString()
      expect(fleetLocaleEnglish.gainKind[kind]).toBeString()
    }
  })

  it('a ficha lista os ganhos ao lado das penalidades', () => {
    const section = readFileSync(
      new URL(
        '../../src/modules/fleet/components/DriverScoreSection.component.tsx',
        import.meta.url,
      ),
      'utf8',
    )

    expect(section).toInclude('summarizeGainsByKind')
    expect(section).toInclude("t('driverGainsTitle')")
  })
})

describe('a leitura da ficha aceita a API com e sem os ganhos (spec 352)', () => {
  const validation = createFleetResponseAdapters()

  it('API nova: devolve os ganhos', () => {
    const result = validation.driverScoreFromApi({ gains: [GAIN], penalties: [], score: 100 })

    expect(result.gains).toEqual([GAIN])
  })

  it('API anterior à spec: sem a chave, os ganhos são lista vazia', () => {
    expect(validation.driverScoreFromApi({ penalties: [], score: 90 }).gains).toEqual([])
  })

  it('ganho com chave desconhecida, tipo inválido ou coordenada é recusado', () => {
    for (const bad of [
      { ...GAIN, latitude: '-23.5' },
      { ...GAIN, kind: 'bonus' },
      { ...GAIN, points: 1.5 },
    ]) {
      expect(() =>
        validation.driverScoreFromApi({ gains: [bad], penalties: [], score: 100 }),
      ).toThrow()
    }
  })
})
