/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import { breakdownToCsv } from '../../src/modules/reports/breakdownCsv.service'
import {
  bucketLabel,
  buildBreakdownTables,
} from '../../src/modules/reports/breakdownTables.service'
import { toDeliveryBreakdowns } from '../../src/modules/reports/deliveryBreakdowns.validation'

const PAYLOAD = {
  data: {
    deliveryHoursByCity: { others: null, rows: [] },
    onTimeByCity: {
      others: { delivered: 4, label: null, onTime: 1, onTimePercent: 25, withEstimate: 4 },
      rows: [
        { delivered: 10, label: '=1+1', onTime: 9, onTimePercent: 90, withEstimate: 10 },
        { delivered: 2, label: null, onTime: 0, onTimePercent: null, withEstimate: 0 },
      ],
    },
    onTimeByRecipient: { others: null, rows: [] },
    returnsByReason: {
      others: null,
      rows: [{ count: 3, reason: null, value: '1500.50' }],
    },
    returnsByRecipient: { others: null, rows: [] },
    stoppedRecipients: {
      inactiveDays: 30,
      rows: [
        { daysSinceLastOrder: 45, label: 'Loja A', lastOrderAt: '2026-10-19T12:00:00Z', orders: 7 },
      ],
      total: 1,
    },
    topRecipients: [{ delivered: 5, label: 'Loja B', value: '99.9' }],
    valueByMonth: { previousTotal: '0', rows: [], total: '0', variationPercent: null },
    valueByWeek: {
      previousTotal: '100',
      rows: [{ bucket: '2026-11-02', previousValue: '100', value: '150' }],
      total: '150',
      variationPercent: 50,
    },
  },
}

describe('relatório detalhado do portal (spec 354 T2.3)', () => {
  const tables = buildBreakdownTables(toDeliveryBreakdowns(PAYLOAD))
  const byFile = (name: string) => tables.find((table) => table.fileName === name)

  test('payload vazio ou torto vira tabelas vazias, sem lançar', () => {
    expect(buildBreakdownTables(toDeliveryBreakdowns(null))).toHaveLength(9)
  })

  test('rótulo nulo vira texto, a linha Outros entra no fim', () => {
    expect(byFile('pontualidade-por-cidade')?.rows).toEqual([
      ['=1+1', '10', '10', '9', '90%'],
      ['Sem informação', '2', '0', 'sem previsão', 'sem previsão'],
      ['Outros', '4', '4', '1', '25%'],
    ])
    expect(byFile('devolucoes-por-motivo')?.rows[0]?.[0]).toBe('Sem motivo informado')
  })

  test('semana e mês são rotulados, com total e variação', () => {
    expect(bucketLabel('2026-11-02')).toBe('02/11')
    expect(bucketLabel('2026-11')).toBe('11/2026')
    const rows = byFile('valor-por-semana')?.rows ?? []
    expect(rows.at(-1)).toEqual(['Variação', '+50%', '—'])
  })

  test('parados mostram a data em dia/mês/ano', () => {
    expect(byFile('clientes-parados')?.rows[0]?.[1]).toBe('19/10/2026')
  })

  test('CSV escapa fórmula: =1+1 sai com aspa na frente', () => {
    const table = byFile('pontualidade-por-cidade')
    if (table === undefined) throw new Error('tabela ausente')
    const csv = breakdownToCsv(table)
    expect(csv.split('\r\n')[1]).toBe("'=1+1;10;10;9;90%")
    expect(csv).not.toContain('\n=1+1')
  })

  test('célula com ponto e vírgula ganha aspas', () => {
    const csv = breakdownToCsv({ columns: ['a'], fileName: 'x', rows: [['x;y']], title: 't' })
    expect(csv).toBe('a\r\n"x;y"')
  })

  test('horas arredondam sem "24 h" e nome com entidade de XML volta ao texto', async () => {
    const { cleanName, formatDuration } = await import(
      '../../src/modules/shared/reportFormat.service'
    )

    expect(formatDuration(47.9)).toBe('2 d')
    expect(formatDuration(47)).toBe('1 d 23 h')
    expect(formatDuration(1 * 24 + 0.2)).toBe('1 d')
    expect(cleanName('VICENTE &amp; REGATIERI LTDA')).toBe('VICENTE & REGATIERI LTDA')
    expect(cleanName('A &lt;B&gt; &#38; C &unknown; D')).toBe('A <B> & C &unknown; D')
  })
})
