/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import {
  AUTOMATIC_SCOPE_LEGEND,
  automaticScopeLegend,
} from '../../src/modules/deliveries/shared/mapStatus.service'

describe('legenda do recorte automático do mapa (spec 354 D5)', () => {
  test('com nota a caminho e sem filtro, o mapa explica que mostra as em andamento', () => {
    expect(AUTOMATIC_SCOPE_LEGEND).toBe(
      'Mostrando as notas em andamento (no barracão e a caminho). Escolha uma situação para ver as outras.',
    )
    expect(automaticScopeLegend({ isFiltered: false, showingTransit: true })).toBe(
      AUTOMATIC_SCOPE_LEGEND,
    )
  })

  test('sem nota a caminho, ou com filtro escolhido, não há legenda', () => {
    expect(automaticScopeLegend({ isFiltered: false, showingTransit: false })).toBeNull()
    expect(automaticScopeLegend({ isFiltered: true, showingTransit: true })).toBeNull()
  })

  test('a seção do mapa desenha a legenda', () => {
    const section = readFileSync(
      new URL('../../src/modules/deliveries/DeliveriesMapSection.component.tsx', import.meta.url),
      'utf8',
    )

    expect(section).toContain('automaticScopeLegend(')
  })
})
