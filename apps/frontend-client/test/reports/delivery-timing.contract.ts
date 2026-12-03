/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import { breakdownToCsv } from '../../src/modules/reports/breakdownCsv.service'
import { toOccurrenceStages } from '../../src/modules/reports/deliveryTiming.validation'
import { buildOccurrenceStageTable } from '../../src/modules/reports/timingTables.service'

const STAGES_PAYLOAD = {
  data: {
    rows: [
      { averageMinutes: 3, samples: 4, stage: 'firstResponse', typeName: '=Avaria' },
      { averageMinutes: 2700, samples: 2, stage: 'resolution', typeName: '=Avaria' },
    ],
  },
}

describe('tempo por etapa da ocorrência no portal (spec 354 T6.7)', () => {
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

  test('CSV escapa fórmula no nome do tipo', () => {
    const csv = breakdownToCsv(buildOccurrenceStageTable(toOccurrenceStages(STAGES_PAYLOAD)))

    expect(csv.split('\r\n')[1]).toStartWith("'=Avaria;")
  })

  test('a tabela usa o formatador único do relatório', () => {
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
