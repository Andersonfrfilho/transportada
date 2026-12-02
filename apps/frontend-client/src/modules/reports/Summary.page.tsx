/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import { useDeliverySummary } from '@/modules/deliveries/queries/portal.query'
import { toPeriodQuery } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { PeriodSelector } from '@/modules/shared/PeriodSelector.component'
import type { PortalClient } from '@/modules/shared/portalClient.service'

type SummaryPageProps = Readonly<{
  client: PortalClient
  onOpen: (tab: 'deliveries' | 'occurrences') => void
  onPeriodChange: (period: DeliveryPeriod) => void
  period: DeliveryPeriod
}>

/** Spec 340 D9: a tela inicial — o que está a caminho, atrasado, com ocorrência aberta e entregue. */
export function SummaryPage({ client, onOpen, onPeriodChange, period }: SummaryPageProps) {
  const periodQuery = toPeriodQuery(period, new Date())
  const summary = useDeliverySummary(client, periodQuery)
  const selector = (
    <PeriodSelector isValid={periodQuery !== null} onChange={onPeriodChange} period={period} />
  )

  if (periodQuery === null) {
    return (
      <section className="page">
        <h1 className="page__title">Resumo</h1>
        {selector}
      </section>
    )
  }
  if (summary.error !== null) {
    return (
      <section className="page">
        <h1 className="page__title">Resumo</h1>
        {selector}
        <p className="page__subtitle">Não foi possível carregar o resumo agora.</p>
        <Button onClick={() => void summary.refetch()} type="button">
          Tentar de novo
        </Button>
      </section>
    )
  }

  if (summary.isLoading || summary.data === undefined) {
    return (
      <section className="page">
        <h1 className="page__title">Resumo</h1>
        {selector}
        <div className="skeleton" />
      </section>
    )
  }
  const counts = summary.data
  const cards: readonly { label: string; target: 'deliveries' | 'occurrences'; value: number }[] = [
    { label: 'A caminho', target: 'deliveries', value: counts.inTransit },
    { label: 'Atrasadas', target: 'deliveries', value: counts.late },
    { label: 'Ocorrências em aberto', target: 'occurrences', value: counts.openOccurrences },
    { label: 'Entregues', target: 'deliveries', value: counts.delivered },
  ]

  return (
    <section className="page">
      <h1 className="page__title">Resumo</h1>
      {selector}
      <p className="page__subtitle">
        {counts.total} nota(s) sob acompanhamento no período; as que ainda estão na estrada entram
        sempre.
      </p>
      <div className="summary-grid">
        {cards.map((card) => (
          <article className="panel" key={card.label}>
            <p className="panel__label">{card.label}</p>
            <p className="panel__value">{card.value}</p>
            <Button variant="secondary" onClick={() => onOpen(card.target)} type="button">
              Ver
            </Button>
          </article>
        ))}
      </div>
    </section>
  )
}
