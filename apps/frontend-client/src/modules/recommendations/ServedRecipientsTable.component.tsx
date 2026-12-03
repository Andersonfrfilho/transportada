/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Badge } from '@/components/ui/badge'
import { formatMoney } from '@/modules/shared/reportFormat.service'
import type {
  ServedRecipient,
  ServedRecipientSortKey,
  SortDirection,
} from '@/modules/shared/recommendation.types'
import {
  formatDay,
  inactivityLabel,
  RECIPIENT_COLUMNS,
  recipientName,
} from './recommendation.service'

type ServedRecipientsTableProps = Readonly<{
  direction: SortDirection
  onSelect: (index: number) => void
  onSort: (key: ServedRecipientSortKey) => void
  rows: readonly ServedRecipient[]
  selectedIndex: number | null
  sort: ServedRecipientSortKey
}>

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const

/** Tabela zebrada dos clientes atendidos; o cabeçalho ordena no servidor e a pílula marca quem esfriou. */
export function ServedRecipientsTable({
  direction,
  onSelect,
  onSort,
  rows,
  selectedIndex,
  sort,
}: ServedRecipientsTableProps) {
  return (
    <div className="ui-table-scroll">
      <table className="ui-table data-table">
        <thead>
          <tr>
            {RECIPIENT_COLUMNS.map((column) => (
              <th
                aria-sort={column.key === sort ? ARIA_SORT[direction] : 'none'}
                key={column.key}
                scope="col"
              >
                <button className="table-sort" onClick={() => onSort(column.key)} type="button">
                  {column.label}
                  {column.key === sort ? (direction === 'asc' ? ' ▲' : ' ▼') : ''}
                </button>
              </th>
            ))}
            <th scope="col">Situação</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((recipient, index) => (
            <tr
              aria-current={index === selectedIndex ? 'true' : undefined}
              className="data-table__row"
              key={`${recipient.label ?? ''}|${recipient.lastOrderAt}|${index}`}
              onClick={() => onSelect(index)}
            >
              <td>{recipientName(recipient)}</td>
              <td>{recipient.city ?? '—'}</td>
              <td>{recipient.delivered}</td>
              <td>{formatMoney(recipient.deliveredValue)}</td>
              <td>{formatDay(recipient.lastOrderAt)}</td>
              <td>{formatDay(recipient.lastDeliveredAt)}</td>
              <td>
                <Badge variant={recipient.isInactive ? 'warning' : 'secondary'}>
                  {inactivityLabel(recipient)}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
