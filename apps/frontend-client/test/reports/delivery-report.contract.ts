/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  deliveriesToCsv,
  escapeCsvCell,
  minutesToHours,
  stageHours,
  summarizeDeliveries,
} from '../../src/modules/reports/deliveryReport.service'
import type { Delivery } from '../../src/modules/shared/portal.types'
import { forecastDelivery } from '../../src/modules/deliveries/shared/deliveryForecast.service'
import { formatDuration, formatMoney } from '../../src/modules/shared/reportFormat.service'

const BASE: Delivery = {
  accessKey: '1'.repeat(44),
  deliveredAt: null,
  destinationCity: null,
  destinationPoint: null,
  lastEvent: null,
  loadedAt: null,
  totalValue: '',
  destinationState: null,
  estimatedArrivalAt: null,
  issuedAt: '2026-11-01T10:00:00.000Z',
  number: '10',
  recipientName: null,
  returnReason: null,
  separationStatus: null,
  series: '1',
  tripStatus: null,
}

describe('relatório de entregas (spec 340)', () => {
  test('separa no prazo de atrasada pela previsão da própria nota', () => {
    const summary = summarizeDeliveries(
      [
        {
          ...BASE,
          deliveredAt: '2026-11-05T10:00:00Z',
          estimatedArrivalAt: '2026-11-06T10:00:00Z',
          separationStatus: 'delivered',
        },
        {
          ...BASE,
          deliveredAt: '2026-11-07T10:00:00Z',
          estimatedArrivalAt: '2026-11-06T10:00:00Z',
          separationStatus: 'delivered',
        },
      ],
      [],
      new Date('2026-11-15T00:00:00Z'),
    )

    expect(summary.onTime).toBe(1)
    expect(summary.late).toBe(1)
    expect(summary.delivered).toBe(2)
  })

  test('célula que o Excel executaria como fórmula vira texto', () => {
    expect(escapeCsvCell('=1+1')).toBe("'=1+1")
    expect(escapeCsvCell('@cmd')).toBe("'@cmd")
    expect(escapeCsvCell('a,b')).toBe('"a,b"')
  })

  test('o CSV não carrega chave de acesso, e leva destino e valor da nota (dono, 03/12/2026)', () => {
    const csv = deliveriesToCsv([BASE])

    expect(csv).not.toContain(BASE.accessKey)
    expect(csv.split('\r\n')[0]).toBe(
      'Nota,Série,Emissão,Destino,Destinatário,Valor,Situação,Previsão,Entregue em,Motivo da devolução,Emissão → separação (h),Separação → carregamento (h),Carregamento → chegada (h),Chegada → entrega (h),Emissão → entrega (h)',
    )
  })

  test('o CSV traz o tempo de cada etapa da nota, e deixa vazio o que não foi medido', () => {
    const csv = deliveriesToCsv([
      {
        ...BASE,
        arrivalToDeliveryMinutes: 90,
        arrivedAt: '2026-12-03T08:00:00.000Z',
        deliveredAt: '2026-12-03T09:30:00.000Z',
        issuedAt: '2026-12-01T08:00:00.000Z',
        loadedAt: '2026-12-02T08:00:00.000Z',
        separatedAt: '2026-12-01T20:00:00.000Z',
      },
    ])
    const row = csv.split('\r\n')[1] ?? ''

    expect(row.endsWith(',12,12,24,1.5,49.5')).toBe(true)
    // Sem carimbo, ou com os dois no mesmo instante: vazio, nunca "0".
    expect(stageHours(null, '2026-12-03T08:00:00.000Z')).toBe('')
    expect(stageHours('2026-12-03T08:00:00.000Z', '2026-12-03T08:00:00.000Z')).toBe('')
    expect(stageHours(undefined, undefined)).toBe('')
    expect(minutesToHours(null)).toBe('')
    expect(minutesToHours(0)).toBe('')
    expect(minutesToHours(90)).toBe('1.5')
  })

  test('previsão: a da rota vale; sem ela, a média do período; concluída não tem', () => {
    const times = {
      daily: [],
      forecast: { completesBy: null, open: 0, overdue: 0, remainingHours: null, withForecast: 0 },
      onTime: 0,
      stages: {
        issuedToDelivered: { hours: 48, samples: 10 },
        issuedToSeparated: { hours: null, samples: 0 },
        arrivedToDelivered: { hours: 3, samples: 9 },
        loadedToArrived: { hours: 2, samples: 9 },
        loadedToDelivered: { hours: 6, samples: 10 },
        separatedToLoaded: { hours: null, samples: 0 },
      },
      value: { delivered: '0', inTransit: '0', total: '0' },
      withEstimate: 0,
    }
    const transit = {
      ...BASE,
      loadedAt: '2026-12-01T10:00:00.000Z',
      separationStatus: 'loaded',
      tripStatus: 'dispatched',
    }

    expect(forecastDelivery(transit, times)).toEqual({
      at: '2026-12-01T16:00:00.000Z',
      isEstimated: true,
    })
    expect(
      forecastDelivery({ ...transit, estimatedArrivalAt: '2026-12-02T08:00:00.000Z' }, times),
    ).toEqual({ at: '2026-12-02T08:00:00.000Z', isEstimated: false })
    expect(
      forecastDelivery({ ...transit, deliveredAt: '2026-12-01T12:00:00.000Z' }, times),
    ).toBeNull()
    expect(forecastDelivery(transit, null)).toBeNull()
  })

  test('duração e valor em português', () => {
    expect(formatDuration(0.5)).toBe('30 min')
    expect(formatDuration(5.5)).toBe('5 h 30 min')
    expect(formatDuration(76)).toBe('3 d 4 h')
    expect(formatDuration(null)).toBe('sem dados')
    expect(formatMoney('1530.4').replace(/\s/gu, ' ')).toBe('R$ 1.530,40')
    expect(formatMoney('')).toBe('—')
  })
})

describe('motivo de devolução em português', () => {
  test('código da lista fechada vira texto; texto livre passa como veio', async () => {
    const { returnReasonLabel } = await import('../../src/modules/shared/returnReason.service')

    expect(returnReasonLabel('establishment_closed')).toBe('Estabelecimento fechado')
    expect(returnReasonLabel('recipient_refused')).toBe('Recusa do destinatário')
    expect(returnReasonLabel('Cliente mudou de endereço')).toBe('Cliente mudou de endereço')
  })
})
