/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  OccurrenceStageKey,
  OccurrenceStages,
  RecipientDwell,
} from '@/modules/shared/deliveryTiming.types'
import { formatDuration } from '@/modules/shared/reportFormat.service'
import type { BreakdownTableData } from './breakdownTables.service'

const NUMBER = new Intl.NumberFormat('pt-BR')
const NO_LABEL = 'Sem informação'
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

export function buildRecipientDwellTable(data: RecipientDwell): BreakdownTableData {
  const together =
    data.recordedTogether > 0
      ? ` ${NUMBER.format(data.recordedTogether)} registradas juntas, fora da conta.`
      : ''
  const truncated =
    data.recipientTotal > data.rows.length
      ? ` Mostrando os ${NUMBER.format(data.rows.length)} mais lentos de ${NUMBER.format(data.recipientTotal)} clientes.`
      : ''

  return {
    columns: ['Cliente', 'Entregas', 'Tempo médio', 'Mediana', 'Acima de 1 h'],
    fileName: 'tempo-no-cliente',
    note: `Da chegada à baixa, do cliente mais lento ao mais rápido.${together}${truncated}`,
    rows: data.rows.map((row) => [
      row.label ?? NO_LABEL,
      NUMBER.format(row.deliveries),
      durationText(row.averageMinutes),
      durationText(row.medianMinutes),
      NUMBER.format(row.overOneHour),
    ]),
    title: 'Tempo no cliente',
  }
}
