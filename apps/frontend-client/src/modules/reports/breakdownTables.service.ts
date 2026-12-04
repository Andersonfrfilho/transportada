/* Copyright (c) 2026 Ada Technology. MIT License. */
import { returnReasonLabel } from '@/modules/shared/returnReason.service'
import type {
  BreakdownList,
  DeliveryBreakdowns,
  ValueSeries,
} from '@/modules/shared/deliveryBreakdowns.types'
import { formatDuration, formatMoney } from '@/modules/shared/reportFormat.service'

export type BreakdownTableData = Readonly<{
  columns: readonly string[]
  fileName: string
  /** Explicação curta sob a tabela (regra da conta, o que ficou de fora). */
  note?: string
  rows: readonly (readonly string[])[]
  title: string
}>

const NUMBER = new Intl.NumberFormat('pt-BR')
const NO_LABEL = 'Sem informação'
const NO_REASON = 'Sem motivo informado'
const OTHERS = 'Outros'

function flatten<TRow>(list: BreakdownList<TRow>): readonly TRow[] {
  return list.others === null ? list.rows : [...list.rows, list.others]
}

function percentText(value: number | null): string {
  return value === null ? '—' : `${NUMBER.format(value)}%`
}

function variationText(value: number | null): string {
  if (value === null) return '—'
  return `${value > 0 ? '+' : ''}${NUMBER.format(value)}%`
}

/** `AAAA-MM-DD` (início da semana) vira "DD/MM"; `AAAA-MM` vira "MM/AAAA". */
export function bucketLabel(bucket: string): string {
  const [year = '', month = '', day] = bucket.split('-')
  return day === undefined ? `${month}/${year}` : `${day}/${month}`
}

const NO_ESTIMATE = 'sem previsão'

function onTimeTable(
  title: string,
  firstColumn: string,
  fileName: string,
  list: DeliveryBreakdowns['onTimeByCity'],
): BreakdownTableData {
  // "No prazo" compara a entrega com a previsão de chegada da parada: sem previsão não há o que medir, e "0" ou "—"
  // pareceria defeito. A linha diz quantas notas tinham previsão e escreve "sem previsão" quando nenhuma tinha.
  const rows = flatten(list).map((row) => [
    row === list.others ? OTHERS : (row.label ?? NO_LABEL),
    NUMBER.format(row.delivered),
    NUMBER.format(row.withEstimate),
    row.withEstimate === 0 ? NO_ESTIMATE : NUMBER.format(row.onTime),
    row.withEstimate === 0 ? NO_ESTIMATE : percentText(row.onTimePercent),
  ])

  return {
    columns: [firstColumn, 'Entregues', 'Com previsão', 'No prazo', '% no prazo'],
    fileName,
    note: 'No prazo = entregue até a previsão de chegada da parada. Nota sem previsão não entra na conta.',
    rows,
    title,
  }
}

function valueSeriesTable(
  title: string,
  fileName: string,
  series: ValueSeries,
): BreakdownTableData {
  const rows = series.rows.map((row) => [
    bucketLabel(row.bucket),
    formatMoney(row.value),
    formatMoney(row.previousValue),
  ])
  rows.push(['Total', formatMoney(series.total), formatMoney(series.previousTotal)])
  rows.push(['Variação', variationText(series.variationPercent), '—'])

  return { columns: ['Período', 'Valor', 'Período anterior'], fileName, rows, title }
}

export function buildBreakdownTables(data: DeliveryBreakdowns): readonly BreakdownTableData[] {
  const reasons = data.returnsByReason
  const returnClients = data.returnsByRecipient
  const stopped = data.stoppedRecipients

  return [
    onTimeTable('Pontualidade por cidade', 'Cidade', 'pontualidade-por-cidade', data.onTimeByCity),
    onTimeTable(
      'Pontualidade por cliente',
      'Cliente',
      'pontualidade-por-cliente',
      data.onTimeByRecipient,
    ),
    {
      columns: ['Motivo', 'Notas', 'Valor'],
      fileName: 'devolucoes-por-motivo',
      rows: flatten(reasons).map((row) => [
        row === reasons.others
          ? OTHERS
          : row.reason === null
            ? NO_REASON
            : returnReasonLabel(row.reason),
        NUMBER.format(row.count),
        formatMoney(row.value),
      ]),
      title: 'Devoluções por motivo',
    },
    {
      columns: ['Cliente', 'Notas', 'Valor'],
      fileName: 'devolucoes-por-cliente',
      rows: flatten(returnClients).map((row) => [
        row === returnClients.others ? OTHERS : (row.label ?? NO_LABEL),
        NUMBER.format(row.count),
        formatMoney(row.value),
      ]),
      title: 'Devoluções por cliente',
    },
    valueSeriesTable('Valor entregue por semana', 'valor-por-semana', data.valueByWeek),
    valueSeriesTable('Valor entregue por mês', 'valor-por-mes', data.valueByMonth),
    {
      columns: ['Cliente', 'Entregues', 'Valor'],
      fileName: 'maiores-clientes',
      rows: data.topRecipients
        .slice(0, 10)
        .map((row) => [
          row.label ?? NO_LABEL,
          NUMBER.format(row.delivered),
          formatMoney(row.value),
        ]),
      title: 'Maiores clientes',
    },
    {
      columns: ['Cliente', 'Último pedido', 'Dias sem comprar', 'Pedidos'],
      fileName: 'clientes-parados',
      rows: stopped.rows.map((row) => [
        row.label ?? NO_LABEL,
        row.lastOrderAt.slice(0, 10).split('-').reverse().join('/'),
        NUMBER.format(row.daysSinceLastOrder),
        NUMBER.format(row.orders),
      ]),
      title: `Clientes que pararam de comprar (${NUMBER.format(stopped.inactiveDays)} dias ou mais)`,
    },
    {
      columns: [
        'Cidade',
        'Entregues',
        'Emissão → entrega',
        'Carregamento → chegada',
        'Chegada → entrega',
        'Carregamento → entrega',
      ],
      fileName: 'tempo-por-cidade',
      rows: flatten(data.deliveryHoursByCity).map((row) => [
        row === data.deliveryHoursByCity.others ? OTHERS : (row.label ?? NO_LABEL),
        NUMBER.format(row.delivered),
        formatDuration(row.issuedToDeliveredHours),
        formatDuration(row.loadedToArrivedHours),
        formatDuration(row.arrivedToDeliveredHours),
        formatDuration(row.loadedToDeliveredHours),
      ]),
      title: 'Tempo de entrega por cidade',
    },
  ]
}

const RETURNS_FILE_NAMES: ReadonlySet<string> = new Set([
  'devolucoes-por-motivo',
  'devolucoes-por-cliente',
])

/** Os dois blocos de devolução, que o portal só mostra com a chave ligada. */
export function isReturnsTable(table: BreakdownTableData): boolean {
  return RETURNS_FILE_NAMES.has(table.fileName)
}
