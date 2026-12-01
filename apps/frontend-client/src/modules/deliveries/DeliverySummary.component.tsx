/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/progress'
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
          <Button
            aria-pressed={selected === item.key}
            className={`summary__counter${item.key === 'late' ? ' summary__counter--alert' : ''}`}
            key={item.key}
            onClick={() => onSelect(selected === item.key ? 'all' : item.key)}
            type="button"
            variant="secondary"
          >
            <span className="summary__label">{item.label}</span>
            <span className="summary__number">{counters[item.key]}</span>
          </Button>
        ))}
      </div>
      <ProgressBar
        completed={overall}
        label="Andamento geral"
        total={100}
        valueText={`${overall}% das ${total} ${total === 1 ? 'nota' : 'notas'}`}
      />
    </section>
  )
}
