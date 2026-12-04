/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { describe, expect, test } from 'bun:test'

import { breakdownToCsv } from '../../src/modules/reports/breakdownCsv.service'
import { buildOccurrenceStageTimings } from '../../src/modules/shared/occurrenceStages.service'
import { ReportOccurrenceTypes } from '../../src/modules/reports/ReportSections.component'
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
    overall: {
      contractorSentCount: 4,
      openAverageAgeMinutes: 90,
      openCount: 2,
      stages: [
        { averageMinutes: 12, samples: 6, stage: 'firstResponse' },
        { averageMinutes: 25, samples: 5, stage: 'deliveredToDriver' },
        { averageMinutes: 180, samples: 1, stage: 'decision' },
        { averageMinutes: 2700, samples: 2, stage: 'resolution' },
      ],
    },
    types: [
      {
        contractorSentCount: 4,
        hasCase: true,
        openAverageAgeMinutes: 90,
        openCount: 2,
        stages: [
          { averageMinutes: 3, samples: 4, stage: 'firstResponse' },
          { averageMinutes: 7, samples: 3, stage: 'deliveredToDriver' },
          { averageMinutes: null, samples: 0, stage: 'decision' },
          { averageMinutes: 2700, samples: 2, stage: 'resolution' },
        ],
        typeName: '=Avaria',
      },
      {
        contractorSentCount: 0,
        hasCase: false,
        openAverageAgeMinutes: null,
        openCount: 0,
        stages: [
          { averageMinutes: null, samples: 0, stage: 'firstResponse' },
          { averageMinutes: null, samples: 0, stage: 'deliveredToDriver' },
          { averageMinutes: null, samples: 0, stage: 'decision' },
          { averageMinutes: null, samples: 0, stage: 'resolution' },
        ],
        typeName: 'Falta',
      },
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
  test('etapa: minutos viram "3 min" e "1 d 21 h"; etapa sem amostra diz "sem registro ainda"', () => {
    const table = buildOccurrenceStageTable(toOccurrenceStages(STAGES_PAYLOAD))

    expect(table.rows).toEqual([
      ['=Avaria', 'Registrada → contratante respondeu', '4', '3 min'],
      ['=Avaria', 'Registrada → resposta entregue ao motorista', '3', '7 min'],
      ['=Avaria', 'Registrada → tratativa decidida', '0', 'sem registro ainda'],
      ['=Avaria', 'Registrada → resolvida', '2', '1 d 21 h'],
      ['Falta', 'Registrada → contratante respondeu', '0', 'sem registro ainda'],
      ['Falta', 'Registrada → resposta entregue ao motorista', '0', 'sem registro ainda'],
      ['Falta', 'Registrada → resolvida', '0', 'sem registro ainda'],
    ])
  })

  test('payload ausente ou torto: sem tipo inventado; tipo vindo sem etapas ganha as quatro vazias', () => {
    expect(buildOccurrenceStageTable(toOccurrenceStages({ data: { types: [] } })).rows).toEqual([])
    expect(buildOccurrenceStageTable(toOccurrenceStages(null)).rows).toEqual([])
    const [type] = toOccurrenceStages({ data: { types: [{ typeName: 'x' }, 7] } }).types

    expect(type?.stages.map((stage) => [stage.stage, stage.averageMinutes])).toEqual([
      ['firstResponse', null],
      ['deliveredToDriver', null],
      ['decision', null],
      ['resolution', null],
    ])
  })

  test('o bloco mostra o geral no topo, as etapas de cada tipo, "—" sem dado e as abertas', () => {
    const html = renderToStaticMarkup(
      createElement(ReportOccurrenceTypes, {
        onSelectType: () => undefined,
        stages: toOccurrenceStages(STAGES_PAYLOAD),
        types: [
          {
            averageResolutionHours: null,
            resolved: 0,
            total: 3,
            totalValue: '1500.5',
            typeName: '=Avaria',
          },
          {
            averageResolutionHours: null,
            resolved: 0,
            total: 1,
            totalValue: null,
            typeName: 'Falta',
          },
        ],
      }),
    )

    expect(html.indexOf('Tempo médio de todas as ocorrências')).toBeLessThan(
      html.indexOf('=Avaria'),
    )
    expect(html).toContain('<strong>12 min</strong>')
    expect(html).toContain('<strong>3 h</strong>')
    expect(html).toContain('<strong>3 min</strong>')
    expect(html).toContain('aria-label="sem registro"')
    expect(html).not.toContain('sem registro ainda')
    expect(html).toContain('<strong>2</strong> em aberto · há <strong>1 h 30 min</strong> em média')
    expect(html).toContain('Ver as ocorrências deste tipo')
    expect(html).toContain('Exportar planilha')
    expect(html).toContain('em notas')
    // Falta nunca foi enviada à contratante: diz isso em vez de "—"; Avaria foi, e não diz.
    expect(html.match(/não passa pela contratante/g)).toHaveLength(2)
    expect(html.match(/em notas/g)).toHaveLength(1)
  })

  test('os carimbos de uma ocorrência viram as mesmas etapas, ignorando carimbo anterior ao registro', () => {
    const stages = buildOccurrenceStageTimings({
      decidedAt: '2026-12-01T13:00:00.000Z',
      deliveredToDriverAt: '2026-12-01T10:15:00.000Z',
      firstResponseAt: '2026-12-01T10:12:00.000Z',
      openedAt: '2026-12-01T10:00:00.000Z',
      resolvedAt: '2026-11-30T10:00:00.000Z',
    })

    expect(stages.map((stage) => [stage.stage, stage.averageMinutes])).toEqual([
      ['firstResponse', 12],
      ['deliveredToDriver', 15],
      ['decision', 180],
      ['resolution', null],
    ])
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
