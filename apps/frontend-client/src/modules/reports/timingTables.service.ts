/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { OccurrenceStageKey, OccurrenceStages } from '@/modules/shared/deliveryTiming.types'
import { formatDuration } from '@/modules/shared/reportFormat.service'
import type { BreakdownTableData } from './breakdownTables.service'

const NUMBER = new Intl.NumberFormat('pt-BR')
const MINUTES_PER_HOUR = 60

const STAGE_LABELS: Readonly<Record<OccurrenceStageKey, string>> = {
  decision: 'Aberta → tratativa decidida',
  firstResponse: 'Aberta → primeira resposta do escritório',
  resolution: 'Aberta → resolvida',
}

/** A duração do tempo médio no mesmo formato de todo o relatório ("1 d 21 h", "3 min"). */
function durationText(minutes: number): string {
  return formatDuration(minutes / MINUTES_PER_HOUR)
}

/** Etapa sem amostra nem chega aqui: a API só devolve as que têm as duas pontas. */
export function buildOccurrenceStageTable(data: OccurrenceStages): BreakdownTableData {
  return {
    columns: ['Tipo de ocorrência', 'Etapa', 'Ocorrências', 'Tempo médio'],
    fileName: 'tempo-por-etapa-da-ocorrencia',
    note: 'Média das ocorrências abertas no período que já têm a etapa registrada. Em ocorrência reaberta vale a primeira resolução.',
    rows: data.rows.map((row) => [
      row.typeName,
      STAGE_LABELS[row.stage],
      NUMBER.format(row.samples),
      durationText(row.averageMinutes),
    ]),
    title: 'Tempo por etapa da ocorrência',
  }
}
