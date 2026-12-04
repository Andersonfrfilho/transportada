/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { DeliveriesMapSection } from '@/modules/deliveries/DeliveriesMapSection.component'
import {
  DELIVERIES_KEY,
  useDeliveryPages,
  useDeliverySummary,
  useOccurrenceStages,
} from '@/modules/deliveries/queries/portal.query'
import { toPeriodQuery } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { AutoRefreshBar } from '@/modules/shared/AutoRefreshBar.component'
import { PeriodSelector } from '@/modules/shared/PeriodSelector.component'
import { ContractorNotBound } from '@/modules/shared/ContractorNotBound.component'
import { ProofExports } from '@/modules/shared/ProofExports.component'
import { ProofsPdfButton } from '@/modules/shared/ProofsPdfButton.component'
import { formatMoney } from '@/modules/shared/reportFormat.service'
import { BreakdownsSection } from './Breakdowns.section'
import { TimingSection } from './Timing.section'
import { CsvExportButton } from './CsvExportButton.component'
import {
  ReportDailyChart,
  ReportForecast,
  ReportOccurrenceTypes,
  ReportStageTimes,
} from './ReportSections.component'
import type { DeliverySummaryCounts } from '@/modules/shared/portal.types'
import type { PortalTarget } from '@/components/PortalHeader.component'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { PortalRequestError } from '@/modules/shared/portalClient.service'

type SummaryPageProps = Readonly<{
  client: PortalClient
  onOpen: (target: PortalTarget) => void
  onPeriodChange: (period: DeliveryPeriod) => void
  period: DeliveryPeriod
}>

const NOT_BOUND_CODE = 'CONTRACTOR_NOT_BOUND'

type Tone = 'alert' | 'copper' | 'ready' | 'slate'

type Kpi = Readonly<{
  hint: string
  label: string
  target: 'deliveries' | 'occurrences'
  tone: Tone
  value: number
}>

const NUMBER = new Intl.NumberFormat('pt-BR')

function percent(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 100)
}

function buildKpis(counts: DeliverySummaryCounts): readonly Kpi[] {
  return [
    {
      hint:
        counts.times === null
          ? 'na estrada agora'
          : `na estrada agora · ${formatMoney(counts.times.value.inTransit)}`,
      label: 'A caminho',
      target: 'deliveries',
      tone: 'copper',
      value: counts.inTransit,
    },
    {
      hint: 'passaram da previsão',
      label: 'Atrasadas',
      target: 'deliveries',
      tone: 'alert',
      value: counts.late,
    },
    {
      hint: 'aguardando tratativa',
      label: 'Ocorrências em aberto',
      target: 'occurrences',
      tone: 'alert',
      value: counts.openOccurrences,
    },
    {
      hint:
        counts.times === null
          ? `${percent(counts.delivered, counts.total)}% do período`
          : `${percent(counts.delivered, counts.total)}% do período · ${formatMoney(counts.times.value.delivered)}`,
      label: 'Entregues',
      target: 'deliveries',
      tone: 'ready',
      value: counts.delivered,
    },
  ]
}

function buildStages(counts: DeliverySummaryCounts) {
  return [
    { label: 'Em separação', tone: 'slate', value: counts.waiting },
    { label: 'A caminho', tone: 'copper', value: counts.inTransit },
    { label: 'Entregues', tone: 'ready', value: counts.delivered },
    { label: 'Devolvidas', tone: 'alert', value: counts.returned },
  ] as const
}

type SummaryHeaderProps = Readonly<{ actions: React.ReactNode; subtitle: string }>

function SummaryHeader({ actions, subtitle }: SummaryHeaderProps) {
  return (
    <div className="page-head">
      <div>
        <h1 className="page__title">Resumo</h1>
        <p className="page__subtitle">{subtitle}</p>
      </div>
      <div className="page-head__actions">{actions}</div>
    </div>
  )
}

function SummarySkeleton() {
  return (
    <div className="kpi-grid" aria-busy="true" aria-label="Carregando o resumo">
      {[0, 1, 2, 3].map((index) => (
        <div className="kpi kpi--loading" key={index}>
          <span className="skeleton-line skeleton-line--short" />
          <span className="skeleton-line skeleton-line--big" />
          <span className="skeleton-line" />
        </div>
      ))}
    </div>
  )
}

/** Spec 340 D9 / 353: a tela inicial — números do período no servidor, andamento por etapa e o mapa do que está a caminho. */
export function SummaryPage({ client, onOpen, onPeriodChange, period }: SummaryPageProps) {
  const periodQuery = toPeriodQuery(period, new Date())
  const summary = useDeliverySummary(client, periodQuery)
  const pages = useDeliveryPages(client, periodQuery)
  const occurrenceStages = useOccurrenceStages(client, periodQuery)
  const loaded = useMemo(
    () => pages.data?.pages.flatMap((page) => page.deliveries) ?? [],
    [pages.data],
  )
  const selector = (
    <>
      <PeriodSelector isValid={periodQuery !== null} onChange={onPeriodChange} period={period} />
      <CsvExportButton client={client} period={periodQuery} />
      <ProofsPdfButton client={client} period={periodQuery} />
      <AutoRefreshBar isPaused={false} queryKey={DELIVERIES_KEY} />
    </>
  )

  if (periodQuery === null) {
    return (
      <section className="page">
        <SummaryHeader actions={selector} subtitle="Escolha um período válido de até um ano." />
      </section>
    )
  }
  if (summary.error instanceof PortalRequestError && summary.error.code === NOT_BOUND_CODE) {
    return <ContractorNotBound title="Resumo" />
  }
  if (summary.error !== null) {
    return (
      <section className="page">
        <SummaryHeader actions={selector} subtitle="Não foi possível carregar o resumo agora." />
        <Button onClick={() => void summary.refetch()} type="button">
          Tentar de novo
        </Button>
      </section>
    )
  }
  const counts = summary.data
  if (summary.isLoading || counts === undefined) {
    return (
      <section className="page">
        <SummaryHeader actions={selector} subtitle="Carregando as notas do período…" />
        <SummarySkeleton />
      </section>
    )
  }

  const stages = buildStages(counts)
  const visibleStages = stages.filter((stage) => stage.value > 0)
  return (
    <section className="page">
      <SummaryHeader
        actions={selector}
        subtitle={`${NUMBER.format(counts.total)} notas no período${counts.times === null ? '' : `, ${formatMoney(counts.times.value.total)} em mercadoria`}. As que ainda estão na estrada entram sempre.`}
      />
      <ProofExports client={client} />
      <div className="kpi-grid">
        {buildKpis(counts).map((kpi) => (
          <button
            className={`kpi kpi--${kpi.tone}`}
            key={kpi.label}
            onClick={() => onOpen({ tab: kpi.target })}
            type="button"
          >
            <span className="kpi__label">{kpi.label}</span>
            <span className="kpi__value">{NUMBER.format(kpi.value)}</span>
            <span className="kpi__hint">{kpi.hint}</span>
          </button>
        ))}
      </div>
      <section aria-label="Andamento das notas por etapa" className="panel stage-panel">
        <h2 className="panel__title">Andamento do período</h2>
        <div aria-label="Notas por etapa" className="stage-bar" role="group">
          {visibleStages.map((stage, index) => (
            <Tooltip
              align={index === 0 ? 'start' : index === visibleStages.length - 1 ? 'end' : 'center'}
              className={`stage-bar__segment stage--${stage.tone}`}
              content={`${stage.label}: ${NUMBER.format(stage.value)} ${stage.value === 1 ? 'nota' : 'notas'} (${percent(stage.value, counts.total)}%)`}
              key={stage.label}
              style={{ flexGrow: stage.value }}
            />
          ))}
        </div>
        <ul className="stage-legend">
          {stages.map((stage) => (
            <li key={stage.label}>
              <span className={`stage-legend__dot stage--${stage.tone}`} />
              <span className="stage-legend__label">{stage.label}</span>
              <strong>{NUMBER.format(stage.value)}</strong>
              <span className="stage-legend__share">{percent(stage.value, counts.total)}%</span>
            </li>
          ))}
        </ul>
      </section>
      {counts.times !== null && (
        <>
          <ReportStageTimes times={counts.times} />
          <div className="report-grid">
            <ReportForecast times={counts.times} />
            <ReportDailyChart times={counts.times} />
          </div>
        </>
      )}
      <ReportOccurrenceTypes
        onSelectType={(occurrenceType) => onOpen({ occurrenceType, tab: 'occurrences' })}
        stages={occurrenceStages.data}
        types={counts.occurrencesByType}
      />
      <BreakdownsSection client={client} period={periodQuery} />
      <TimingSection client={client} period={periodQuery} />
      <DeliveriesMapSection
        client={client}
        deliveries={loaded}
        onSelect={(accessKey) => onOpen({ accessKey, tab: 'deliveries' })}
        selectedKey={null}
      />
    </section>
  )
}
