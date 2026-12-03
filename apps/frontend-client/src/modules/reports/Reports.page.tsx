/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import { useDeliveries, useDeliverySummary } from '@/modules/deliveries/queries/portal.query'
import { toPeriodQuery } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { PeriodSelector } from '@/modules/shared/PeriodSelector.component'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { deliveriesToCsv, filterByPeriod } from './deliveryReport.service'

type ReportsPageProps = Readonly<{
  client: PortalClient
  onPeriodChange: (period: DeliveryPeriod) => void
  period: DeliveryPeriod
}>

/** Spec 340 D8: relatório do período, com exportação CSV. Só o que o portal já mostra — sem frete, custo ou margem. */
export function ReportsPage({ client, onPeriodChange, period }: ReportsPageProps) {
  const periodQuery = toPeriodQuery(period, new Date())
  const counts = useDeliverySummary(client, periodQuery).data
  const deliveries = useDeliveries(client)
  const inPeriod = filterByPeriod(deliveries.data ?? [], {
    from: periodQuery?.from ?? '',
    to: periodQuery?.to ?? '',
  })

  function download() {
    const blob = new Blob(['﻿', deliveriesToCsv(inPeriod)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'entregas.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const shown = (value: number | undefined): string => (value === undefined ? '…' : String(value))
  const rows: readonly (readonly [string, string])[] = [
    ['Notas no período', shown(counts?.total)],
    ['Entregues', shown(counts?.delivered)],
    ['Atrasadas', shown(counts?.late)],
    ['A caminho', shown(counts?.inTransit)],
    ['Em separação', shown(counts?.waiting)],
    ['Devolvidas', shown(counts?.returned)],
    ['Ocorrências em aberto', shown(counts?.openOccurrences)],
  ]

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1 className="page__title">Relatórios</h1>
          <p className="page__subtitle">Números do período contados sobre todas as suas notas.</p>
        </div>
        <div className="page-head__actions">
          <PeriodSelector
            isValid={periodQuery !== null}
            onChange={onPeriodChange}
            period={period}
          />
        </div>
      </div>
      <article className="panel report-table">
        {rows.map(([label, value]) => (
          <div className="panel__row" key={label}>
            <span className="panel__label">{label}</span>
            <span className="panel__value">{value}</span>
          </div>
        ))}
      </article>
      <Button disabled={inPeriod.length === 0} onClick={download} type="button">
        Exportar CSV
      </Button>
    </section>
  )
}
