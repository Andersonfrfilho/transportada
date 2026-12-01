/* Copyright (c) 2026 Ada Technology. MIT License. */
import { DeliveryProgressBar } from './DeliveryProgressBar.component'
import type { DeliveryCounters, DeliveryStatusFilter } from './shared/deliveryList.service'

type DeliverySummaryProps = Readonly<{
  counters: DeliveryCounters
  onSelect: (status: DeliveryStatusFilter) => void
  overall: number
  selected: DeliveryStatusFilter
  total: number
}>

const ITEMS: readonly { key: Exclude<DeliveryStatusFilter, 'all'>; label: string }[] = [
  { key: 'transit', label: 'A caminho' },
  { key: 'separating', label: 'Em separação' },
  { key: 'late', label: 'Atrasadas' },
  { key: 'delivered', label: 'Entregues' },
  { key: 'returned', label: 'Devolvidas' },
]

/** Spec 348 D13.1/D13.2: contadores que também filtram, e o andamento geral das notas do período. */
export function DeliverySummary({
  counters,
  onSelect,
  overall,
  selected,
  total,
}: DeliverySummaryProps) {
  return (
    <section aria-label="Resumo das entregas" className="panel summary">
      <div className="summary__counters">
        {ITEMS.map((item) => (
          <button
            aria-pressed={selected === item.key}
            className={`summary__counter secondary${item.key === 'late' ? ' summary__counter--alert' : ''}`}
            key={item.key}
            onClick={() => onSelect(selected === item.key ? 'all' : item.key)}
            type="button"
          >
            <span className="summary__label">{item.label}</span>
            <span className="summary__number">{counters[item.key]}</span>
          </button>
        ))}
      </div>
      <DeliveryProgressBar label="Andamento geral" percent={overall} />
      <p className="panel__label">
        {overall}% das {total} {total === 1 ? 'nota' : 'notas'}
      </p>
    </section>
  )
}
