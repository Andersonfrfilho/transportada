/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import { useDeliveries, useDeliverySummary } from '@/modules/deliveries/queries/portal.query'
import { toPeriodQuery } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { PeriodSelector } from '@/modules/shared/PeriodSelector.component'
import { ProofsPdfButton } from '@/modules/shared/ProofsPdfButton.component'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { deliveriesToCsv, filterByPeriod } from './deliveryReport.service'
import {
  ReportDailyChart,
  ReportForecast,
  ReportKpis,
  ReportStageTimes,
  ReportStatusTable,
} from './ReportSections.component'

type ReportsPageProps = Readonly<{
  client: PortalClient
  onPeriodChange: (period: DeliveryPeriod) => void
  period: DeliveryPeriod
}>

function ReportsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando o relatório">
      <div className="kpi-grid">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="kpi" key={index}>
            <span className="skeleton-line skeleton-line--short" />
            <span className="skeleton-line skeleton-line--big" />
            <span className="skeleton-line" />
          </div>
        ))}
      </div>
      <div className="panel">
        <span className="skeleton-line skeleton-line--short" />
        <span className="skeleton-line skeleton-line--big" />
      </div>
    </div>
  )
}

/**
 * Spec 340 D8 / 353: relatório do período para o cliente — quantidade e valor das notas, tempo
 * médio de cada etapa, previsão de conclusão do que está em aberto e entregas por dia. Tudo
 * contado no servidor sobre todas as notas do período; sem frete, custo ou margem.
 */
export function ReportsPage({ client, onPeriodChange, period }: ReportsPageProps) {
  const periodQuery = toPeriodQuery(period, new Date())
  const summary = useDeliverySummary(client, periodQuery)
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

  const counts = summary.data
  const times = counts?.times ?? null

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1 className="page__title">Relatórios</h1>
          <p className="page__subtitle">
            Quantidade, valor e tempos das suas notas no período, contados sobre todas elas.
          </p>
        </div>
        <div className="page-head__actions">
          <PeriodSelector
            isValid={periodQuery !== null}
            onChange={onPeriodChange}
            period={period}
          />
          <Button
            disabled={inPeriod.length === 0}
            onClick={download}
            type="button"
            variant="secondary"
          >
            Exportar CSV
          </Button>
          <ProofsPdfButton client={client} period={periodQuery} />
        </div>
      </div>
      {summary.error !== null ? (
        <div className="panel">
          <p className="map-panel__empty">Não foi possível carregar o relatório agora.</p>
          <Button onClick={() => void summary.refetch()} type="button">
            Tentar de novo
          </Button>
        </div>
      ) : counts === undefined ? (
        <ReportsSkeleton />
      ) : (
        <>
          <ReportKpis counts={counts} times={times} />
          {times !== null && (
            <>
              <ReportStageTimes times={times} />
              <div className="report-grid">
                <ReportForecast times={times} />
                <ReportDailyChart times={times} />
              </div>
            </>
          )}
          <ReportStatusTable counts={counts} />
        </>
      )}
    </section>
  )
}
