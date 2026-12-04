/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { MapMarker } from '@/modules/deliveries/shared/mapBounds.service'
import { escapeCsvCell } from '@/modules/reports/deliveryReport.service'
import { formatMoney } from '@/modules/shared/reportFormat.service'
import type {
  CoverageFrequency,
  ServedRecipient,
  ServedRecipientSortKey,
} from '@/modules/shared/recommendation.types'

export const RECIPIENTS_PER_PAGE = 20
/** Teto da API por página; a planilha de "todos do filtro" pede nesse tamanho. */
export const RECIPIENTS_EXPORT_PAGE_SIZE = 100
/** A planilha para de pedir páginas aqui: 5.000 clientes já é uma planilha, não uma tela. */
export const RECIPIENTS_EXPORT_MAX_PAGES = 50

export const COVERAGE_FREQUENCY_LABEL: Readonly<Record<CoverageFrequency, string>> = {
  monthly: 'algumas vezes por mês',
  weekly: 'toda semana',
}

export const RECIPIENT_COLUMNS: readonly { key: ServedRecipientSortKey; label: string }[] = [
  { key: 'label', label: 'Cliente' },
  { key: 'city', label: 'Cidade' },
  { key: 'delivered', label: 'Entregas' },
  { key: 'deliveredValue', label: 'Valor entregue' },
  { key: 'lastOrderAt', label: 'Último pedido' },
  { key: 'lastDeliveredAt', label: 'Última entrega' },
]

export function recipientName(recipient: ServedRecipient): string {
  return recipient.label ?? 'Cliente sem nome'
}

export function formatDay(value: string | null): string {
  if (value === null) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
}

export function inactivityLabel(recipient: ServedRecipient): string {
  if (!recipient.isInactive) return 'Ativo'

  return `Inativo há ${recipient.daysSinceLastOrder} dias`
}

/** Só quem tem coordenada vira pino; inativo usa a cor de alerta e o texto diz o motivo. */
export function toRecipientMarkers(rows: readonly ServedRecipient[]): readonly MapMarker[] {
  return rows.flatMap((recipient, index): MapMarker[] => {
    if (recipient.pin === null) return []

    return [
      {
        destination: null,
        id: String(index),
        kind: 'destination',
        label: `${recipientName(recipient)} · ${inactivityLabel(recipient)}`,
        point: recipient.pin,
        status: recipient.isInactive ? 'late' : 'delivered',
      },
    ]
  })
}

const CSV_HEADER = [
  'Cliente',
  'Cidade',
  'Entregas',
  'Valor entregue',
  'Último pedido',
  'Última entrega',
  'Situação',
]

/** Ponto e vírgula, como as demais planilhas do portal; sem documento do cliente. */
export function recipientsToCsv(rows: readonly ServedRecipient[]): string {
  const lines = rows.map((recipient) =>
    [
      recipientName(recipient),
      recipient.city ?? '',
      String(recipient.delivered),
      formatMoney(recipient.deliveredValue),
      formatDay(recipient.lastOrderAt),
      formatDay(recipient.lastDeliveredAt),
      inactivityLabel(recipient),
    ]
      .map((cell) => {
        const escaped = escapeCsvCell(cell)
        return escaped.includes(';') && !escaped.startsWith('"') ? `"${escaped}"` : escaped
      })
      .join(';'),
  )

  return [CSV_HEADER.join(';'), ...lines].join('\r\n')
}
