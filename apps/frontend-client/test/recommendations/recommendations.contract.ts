/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import {
  COVERAGE_FREQUENCY_LABEL,
  inactivityLabel,
  recipientsToCsv,
  toRecipientMarkers,
} from '../../src/modules/recommendations/recommendation.service'
import {
  toCoverageCities,
  toPortalFeatures,
  toServedRecipients,
} from '../../src/modules/recommendations/recommendation.validation'
import { createPortalClient } from '../../src/modules/shared/portalClient.service'
import type { ServedRecipient } from '../../src/modules/shared/recommendation.types'

function readSource(relativePath: string): string {
  return readFileSync(new URL(`../../src/${relativePath}`, import.meta.url), 'utf8')
}

const ACTIVE: ServedRecipient = {
  city: 'Franca/SP',
  daysSinceLastOrder: 3,
  delivered: 4,
  deliveredValue: '1530.40',
  isInactive: false,
  label: 'Mercado Aurora',
  lastDeliveredAt: '2026-11-30T13:00:00.000Z',
  lastOrderAt: '2026-11-29T09:00:00.000Z',
  pin: { latitude: -20.5, longitude: -47.4 },
}
const INACTIVE: ServedRecipient = {
  ...ACTIVE,
  daysSinceLastOrder: 92,
  isInactive: true,
  label: '=cmd|calc',
  pin: null,
}

function recordingClient(response: unknown = { data: {} }) {
  const calls: { path: string }[] = []
  const client = createPortalClient({
    apiUrl: 'https://api.test',
    fetch: (input) => {
      calls.push({
        path: (input instanceof Request ? input.url : input.toString()).replace(
          'https://api.test',
          '',
        ),
      })
      return Promise.resolve(new Response(JSON.stringify(response), { status: 200 }))
    },
    getAccessToken: () => Promise.resolve('token'),
  })

  return { calls, client }
}

describe('Recomendações do portal (spec 354 T3.4)', () => {
  test('as chaves ausentes ou malformadas valem desligado', () => {
    expect(toPortalFeatures(null)).toEqual({
      assistantEnabled: false,
      coverageCitiesEnabled: false,
      inactiveRecipientDays: 0,
      pickupsEnabled: false,
      recommendationsEnabled: false,
    })
    expect(
      toPortalFeatures({ data: { recommendationsEnabled: 'true' } }).recommendationsEnabled,
    ).toBe(false)
    expect(
      toPortalFeatures({ data: { recommendationsEnabled: true } }).recommendationsEnabled,
    ).toBe(true)
  })

  test('as cidades sugeridas guardam só cidade, código, UF e faixa; campo a mais e faixa numérica caem', () => {
    const cities = toCoverageCities({
      data: {
        cities: [
          { city: 'Franca', cityCode: '3516200', frequency: 'weekly', state: 'SP', trips: 13 },
          { city: 'Batatais', cityCode: '3505708', frequency: 12, state: 'SP' },
          { city: 'Jaboticabal', cityCode: '3524303', frequency: 'monthly', state: 'SP' },
        ],
      },
    })

    expect(cities).toEqual([
      { city: 'Franca', cityCode: '3516200', frequency: 'weekly', state: 'SP' },
      { city: 'Jaboticabal', cityCode: '3524303', frequency: 'monthly', state: 'SP' },
    ])
    expect(JSON.stringify(cities)).not.toContain('trips')
  })

  test('as faixas têm o texto do dono e nenhuma mostra número', () => {
    expect(COVERAGE_FREQUENCY_LABEL).toEqual({
      monthly: 'algumas vezes por mês',
      weekly: 'toda semana',
    })
    expect(Object.values(COVERAGE_FREQUENCY_LABEL).join(' ')).not.toMatch(/\d/u)
  })

  test('a lista lê o formato da API e trata pino ausente', () => {
    const result = toServedRecipients({
      data: { inactiveDays: 45, page: 2, perPage: 20, rows: [ACTIVE, INACTIVE], total: 41 },
    })

    expect(result.total).toBe(41)
    expect(result.rows[1]?.pin).toBeNull()
    expect(result.rows[0]?.pin).toEqual({ latitude: -20.5, longitude: -47.4 })
    expect(toServedRecipients(undefined).rows).toEqual([])
  })

  test('só quem tem coordenada vira pino, e o inativo usa a cor de alerta com o motivo no texto', () => {
    const markers = toRecipientMarkers([
      ACTIVE,
      INACTIVE,
      { ...INACTIVE, pin: { latitude: 1, longitude: 2 } },
    ])

    expect(markers.map((marker) => marker.status)).toEqual(['delivered', 'late'])
    expect(markers[1]?.label).toContain('Inativo há 92 dias')
    expect(inactivityLabel(ACTIVE)).toBe('Ativo')
  })

  test('a planilha usa ponto e vírgula, neutraliza fórmula e não leva documento', () => {
    const csv = recipientsToCsv([ACTIVE, INACTIVE])
    const [header, first, second] = csv.split('\r\n')

    expect(header).toBe(
      'Cliente;Cidade;Entregas;Valor entregue;Último pedido;Última entrega;Situação',
    )
    expect(first).toContain('Mercado Aurora;Franca/SP;4;')
    expect(second?.startsWith("'=cmd|calc")).toBe(true)
    expect(csv).not.toMatch(/cnpj|cpf|taxId|document/iu)
  })

  test('o cliente da API pede só os parâmetros da lista fechada e nunca um documento', async () => {
    const { calls, client } = recordingClient()

    await client.listServedRecipients({
      period: { from: '2026-11-01' },
      query: {
        direction: 'desc',
        onlyInactive: true,
        page: 2,
        perPage: 20,
        search: ' aurora ',
        sort: 'deliveredValue',
      },
    })
    await client.listCoverageCities()
    await client.readPortalFeatures()

    const [recipients, coverage, features] = calls
    expect(recipients?.path.startsWith('/client/me/recommendations/recipients?')).toBe(true)
    const parameters = new URL(`https://x${recipients?.path}`).searchParams
    expect([...parameters.keys()].sort()).toEqual([
      'direction',
      'from',
      'inactive',
      'page',
      'perPage',
      'q',
      'sort',
    ])
    expect(parameters.get('q')).toBe('aurora')
    expect(coverage?.path).toBe('/client/me/recommendations/coverage-cities')
    expect(features?.path).toBe('/client/me/portal-features')
  })

  test('a aba some quando a chave está desligada e a página trata CONTRACTOR_NOT_BOUND', () => {
    const policy = readSource('modules/shared/hiddenPortalTabs.policy.ts')
    const page = readSource('modules/recommendations/Recommendations.page.tsx')

    expect(policy).toContain(
      "features?.recommendationsEnabled !== true) hidden.add('recommendations')",
    )
    expect(page).toContain('CONTRACTOR_NOT_BOUND')
    expect(page).toContain('<ContractorNotBound')
    expect(page).toContain('features.coverageCitiesEnabled &&')
  })

  test('as telas novas não usam estilo na linha nem controle nativo de seleção', () => {
    for (const file of [
      'Recommendations.page.tsx',
      'ServedRecipientsTable.component.tsx',
      'CoverageCities.component.tsx',
      'RecipientsMap.component.tsx',
      'RecipientsExportButtons.component.tsx',
    ]) {
      const source = readSource(`modules/recommendations/${file}`)
      expect(source).not.toContain('style={{')
      expect(source).not.toContain('<select')
    }
  })
})
