/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import { breakdownToCsv } from '../../src/modules/reports/breakdownCsv.service'
import {
  toOccurrenceStages,
  toRecipientDwell,
} from '../../src/modules/reports/deliveryTiming.validation'
import {
  buildOccurrenceStageTable,
  buildRecipientDwellTable,
} from '../../src/modules/reports/timingTables.service'

const STAGES_PAYLOAD = {
  data: {
    rows: [
      { averageMinutes: 3, samples: 4, stage: 'firstResponse', typeName: '=Avaria' },
      { averageMinutes: 2700, samples: 2, stage: 'resolution', typeName: '=Avaria' },
    ],
  },
}
const DWELL_PAYLOAD = {
  data: {
    recipientTotal: 3,
    recordedTogether: 2,
    rows: [
      {
        averageMinutes: 75,
        deliveries: 2,
        label: 'Mercado Aurora',
        medianMinutes: 75,
        overOneHour: 1,
      },
      { averageMinutes: 10, deliveries: 1, label: null, medianMinutes: 10, overOneHour: 0 },
    ],
  },
}

describe('tempo por etapa da ocorrência e tempo no cliente no portal (spec 354 T6.7/T6.8)', () => {
  test('etapa: minutos viram "3 min" e "1 d 21 h"; só as etapas devolvidas aparecem', () => {
    const table = buildOccurrenceStageTable(toOccurrenceStages(STAGES_PAYLOAD))

    expect(table.rows).toEqual([
      ['=Avaria', 'Aberta → primeira resposta do escritório', '4', '3 min'],
      ['=Avaria', 'Aberta → resolvida', '2', '1 d 21 h'],
    ])
  })

  test('etapa sem dado: a tabela vem vazia, sem linha inventada nem zero', () => {
    expect(buildOccurrenceStageTable(toOccurrenceStages({ data: { rows: [] } })).rows).toEqual([])
    expect(buildOccurrenceStageTable(toOccurrenceStages(null)).rows).toEqual([])
    expect(
      toOccurrenceStages({ data: { rows: [{ stage: 'unknown', typeName: 'x' }, 7] } }).rows,
    ).toEqual([])
  })

  test('tempo no cliente: média, mediana e acima de 1 h, com a nota das registradas juntas', () => {
    const table = buildRecipientDwellTable(toRecipientDwell(DWELL_PAYLOAD))

    expect(table.rows).toEqual([
      ['Mercado Aurora', '2', '1 h 15 min', '1 h 15 min', '1'],
      ['Sem informação', '1', '10 min', '10 min', '0'],
    ])
    expect(table.note).toContain('2 registradas juntas, fora da conta')
    expect(table.note).toContain('Mostrando os 2 mais lentos de 3 clientes')
  })

  test('sem registradas juntas e sem corte, a nota não cita nenhuma das duas', () => {
    const table = buildRecipientDwellTable(
      toRecipientDwell({ data: { ...DWELL_PAYLOAD.data, recipientTotal: 2, recordedTogether: 0 } }),
    )

    expect(table.note).not.toContain('juntas')
    expect(table.note).not.toContain('Mostrando')
  })

  test('CSV escapa fórmula no nome do tipo', () => {
    const csv = breakdownToCsv(buildOccurrenceStageTable(toOccurrenceStages(STAGES_PAYLOAD)))

    expect(csv.split('\r\n')[1]).toStartWith("'=Avaria;")
  })

  test('as duas tabelas usam o formatador único do relatório', () => {
    const source = readFileSync(
      new URL('../../src/modules/reports/timingTables.service.ts', import.meta.url),
      'utf8',
    )

    expect(source).toInclude(
      "import { formatDuration } from '@/modules/shared/reportFormat.service'",
    )
    expect(source).not.toMatch(/Math\.(round|floor)/u)
  })
})
