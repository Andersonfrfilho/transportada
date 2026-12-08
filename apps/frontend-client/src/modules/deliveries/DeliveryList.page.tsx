/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { CountBadge } from '@/components/ui/count-badge'
import { FilterPills } from '@/components/ui/filter-pills'
import type { FilterPill } from '@/components/ui/filter-pills'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { ProgressBar } from '@/components/ui/progress'
import { Select } from '@/components/ui/select'
import { DeliveriesMapSection } from './DeliveriesMapSection.component'
import { DeliverySummary } from './DeliverySummary.component'
import { DeliveryTable, deliveryRowId } from './DeliveryTable.component'
import type { DeliveryColumn } from './DeliveryTable.component'
import { DELIVERIES_KEY, useDeliveryPages, useDeliverySummary } from './queries/portal.query'
import {
  completedShare,
  countDeliveries,
  overallProgress,
  exportProgressText,
  fetchAllDeliveries,
  showsDeliveryPanels,
  toDeliveryCounters,
} from './shared/deliveryList.service'
import type { DeliveryStatusFilter } from './shared/deliveryList.service'
import { toPeriodQuery } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { AutoRefreshBar } from '@/modules/shared/AutoRefreshBar.component'
import { PeriodSelector } from '@/modules/shared/PeriodSelector.component'
import { ContractorNotBound } from '@/modules/shared/ContractorNotBound.component'
import { ProofExports } from '@/modules/shared/ProofExports.component'
import { ProofsPdfButton } from '@/modules/shared/ProofsPdfButton.component'
import type { Delivery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { PortalRequestError } from '@/modules/shared/portalClient.service'
import { deliveriesToCsv } from '@/modules/reports/deliveryReport.service'

const NOT_BOUND_CODE = 'CONTRACTOR_NOT_BOUND'
/** Linhas por página da tabela; o cursor do servidor traz mais quando a última página carregada acaba. */
const ROWS_PER_PAGE = 20
/** Espera depois da última tecla antes de buscar no servidor. */
const SEARCH_DELAY_MS = 350

const STATUS_LABELS: Record<DeliveryStatusFilter, string> = {
  all: 'Todas',
  delivered: 'Entregues',
  late: 'Atrasadas',
  returned: 'Devolvidas',
  separating: 'Em separação',
  transit: 'A caminho',
}

const COLUMN_LABELS: Record<DeliveryColumn, string> = {
  eta: 'Previsão',
  progress: 'Andamento',
  status: 'Situação',
}

/** "Entregues · busca "Franca"" — o que o cliente confere na janela de comprovantes. */
function proofsFilterSummary(status: DeliveryStatusFilter, search: string): string | null {
  const parts = [
    ...(status === 'all' ? [] : [STATUS_LABELS[status]]),
    ...(search === '' ? [] : [`busca "${search}"`]),
  ]
  return parts.length === 0 ? null : parts.join(' · ')
}

/** O cursor é sem estado: a nota que muda de grupo entre dois cliques pode vir em duas páginas. */
function dedupeByAccessKey(deliveries: readonly Delivery[]): readonly Delivery[] {
  const seen = new Set<string>()

  return deliveries.filter((delivery) => {
    if (seen.has(delivery.accessKey)) return false
    seen.add(delivery.accessKey)
    return true
  })
}

type DeliveryListPageProps = Readonly<{
  client: PortalClient
  /** Nota a abrir ao entrar na aba (pino do Resumo); consumida uma vez. */
  initialAccessKey: string | null
  /** Busca e situação com que a lista abre (cartão "ver todas" do assistente). */
  initialSearch?: string
  initialStatus?: DeliveryStatusFilter
  onPeriodChange: (period: DeliveryPeriod) => void
  onTargetConsumed: () => void
  period: DeliveryPeriod
}>

export function DeliveryListPage({
  client,
  initialAccessKey,
  initialSearch = '',
  initialStatus = 'all',
  onPeriodChange,
  onTargetConsumed,
  period,
}: DeliveryListPageProps) {
  const periodQuery = toPeriodQuery(period, new Date())
  const [status, setStatus] = useState<DeliveryStatusFilter>(initialStatus)
  const [search, setSearch] = useState(initialSearch)
  const [appliedSearch, setAppliedSearch] = useState(initialSearch)
  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search])
  // Situação e busca filtram no servidor: o contador e a lista contam as mesmas notas.
  const deliveries = useDeliveryPages(client, periodQuery, { search: appliedSearch, status })
  const serverSummary = useDeliverySummary(client, periodQuery)
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [hidden, setHidden] = useState<ReadonlySet<DeliveryColumn>>(new Set())
  const [page, setPage] = useState(0)
  const [isExporting, setIsExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  const [exportedCount, setExportedCount] = useState(0)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const pendingScrollKeyRef = useRef<string | null>(null)
  const now = useMemo(() => new Date(), [deliveries.dataUpdatedAt])

  const inPeriod = useMemo(
    () => dedupeByAccessKey(deliveries.data?.pages.flatMap((page) => page.deliveries) ?? []),
    [deliveries.data],
  )
  const serverCounts = serverSummary.data
  const counters = useMemo(
    () =>
      serverCounts === undefined
        ? countDeliveries(inPeriod, now)
        : toDeliveryCounters(serverCounts),
    [serverCounts, inPeriod, now],
  )
  const rows = inPeriod
  /** Total do filtro, do servidor; com busca o total só se sabe ao chegar à última página. */
  const knownTotal =
    appliedSearch !== '' || serverCounts === undefined
      ? null
      : status === 'all'
        ? serverCounts.total
        : counters[status]
  const pageCount = Math.max(
    1,
    Math.ceil((deliveries.hasNextPage ? (knownTotal ?? rows.length) : rows.length) / ROWS_PER_PAGE),
  )
  const isPageCountExact = !deliveries.hasNextPage || knownTotal !== null

  /** Alfinete do mapa: vai à página da nota, abre o detalhe dela e rola até a linha. */
  const openFromMap = useCallback(
    (accessKey: string) => {
      const index = rows.findIndex((row) => row.accessKey === accessKey)
      if (index >= 0) setPage(Math.floor(index / ROWS_PER_PAGE))
      pendingScrollKeyRef.current = accessKey
      setOpenKey(accessKey)
    },
    [rows],
  )

  useEffect(() => {
    if (initialAccessKey === null || deliveries.isLoading) return
    openFromMap(initialAccessKey)
    onTargetConsumed()
  }, [initialAccessKey, deliveries.isLoading, openFromMap, onTargetConsumed])

  useEffect(() => {
    const key = pendingScrollKeyRef.current
    if (key === null || key !== openKey) return
    const row = document.getElementById(deliveryRowId(key))
    if (row === null) return
    pendingScrollKeyRef.current = null
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    row.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    row.querySelector('button')?.focus({ preventScroll: true })
  }, [openKey, page, rows])

  /** Vai à página pedida, buscando no servidor as páginas que faltam até ela (ou até a última). */
  async function goToPage(target: number) {
    let loaded = rows.length
    let hasMore = deliveries.hasNextPage
    while (hasMore && loaded < (target + 1) * ROWS_PER_PAGE) {
      const result = await deliveries.fetchNextPage()
      loaded = dedupeByAccessKey(result.data?.pages.flatMap((item) => item.deliveries) ?? []).length
      hasMore = result.hasNextPage
    }
    setPage(Math.max(0, Math.min(target, Math.ceil(loaded / ROWS_PER_PAGE) - 1)))
  }

  if (deliveries.isLoading && deliveries.data === undefined) {
    return (
      <section className="page">
        <h1 className="page__title">Minhas entregas</h1>
        <div aria-busy="true" aria-label="Carregando as entregas" className="panel table-skeleton">
          {Array.from({ length: 8 }, (_, index) => (
            <div className="table-skeleton__row" key={index}>
              <span className="skeleton-line skeleton-line--short" />
              <span className="skeleton-line" />
              <span className="skeleton-line skeleton-line--short" />
              <span className="skeleton-line skeleton-line--short" />
            </div>
          ))}
        </div>
      </section>
    )
  }

  /**
   * Conta sem vínculo é o único erro que a tela explica por extenso: a pessoa não tem o que fazer a
   * respeito sozinha, e "não foi possível carregar" a deixaria tentando de novo para sempre.
   */
  if (deliveries.error instanceof PortalRequestError && deliveries.error.code === NOT_BOUND_CODE) {
    return <ContractorNotBound title="Minhas entregas" />
  }

  if (deliveries.error !== null) {
    return (
      <section className="page">
        <h1 className="page__title">Minhas entregas</h1>
        <PeriodSelector isValid={periodQuery !== null} onChange={onPeriodChange} period={period} />
        <p className="page__subtitle">Não foi possível carregar suas entregas agora.</p>
        <Button onClick={() => void deliveries.refetch()} type="button">
          Tentar de novo
        </Button>
      </section>
    )
  }

  const all = inPeriod
  const pills: readonly FilterPill[] = [
    ...(status === 'all'
      ? []
      : [
          {
            id: 'status',
            label: 'Situação',
            onRemove: () => {
              setStatus('all')
              setPage(0)
            },
            removeLabel: 'Remover filtro de situação',
            value: STATUS_LABELS[status],
          },
        ]),
    ...(search === ''
      ? []
      : [
          {
            id: 'search',
            label: 'Busca',
            onRemove: () => {
              setSearch('')
              setPage(0)
            },
            removeLabel: 'Remover busca',
            value: search,
          },
        ]),
  ]
  const activeFilters = Number(status !== 'all') + Number(search !== '')

  function clearFilters() {
    setStatus('all')
    setSearch('')
    setPage(0)
  }

  function toggleColumn(column: DeliveryColumn) {
    setHidden((current) => {
      const next = new Set(current)
      if (next.has(column)) next.delete(column)
      else next.add(column)

      return next
    })
  }

  async function download() {
    if (periodQuery === null || isExporting) return
    setIsExporting(true)
    setExportedCount(0)
    setExportFailed(false)
    try {
      const everything = await fetchAllDeliveries(
        client.listDeliveryPage,
        periodQuery,
        {
          search: appliedSearch,
          status,
        },
        setExportedCount,
      )
      saveCsv(everything)
    } catch {
      setExportFailed(true)
    } finally {
      setIsExporting(false)
    }
  }

  function saveCsv(everything: readonly Delivery[]) {
    const blob = new Blob(['﻿', deliveriesToCsv(everything)], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'minhas-entregas.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1 className="page__title">Minhas entregas</h1>
          <p className="page__subtitle">
            {all.length === 0 && activeFilters === 0
              ? 'Nenhuma nota sua neste período.'
              : 'Acompanhe as notas que estamos entregando para você. A posição se atualiza sozinha.'}
          </p>
        </div>
        <div className="page-head__actions">
          <PeriodSelector
            isValid={periodQuery !== null}
            onChange={onPeriodChange}
            period={period}
          />
          <ProofsPdfButton
            client={client}
            filter={{ search: appliedSearch, status: status === 'all' ? undefined : status }}
            filterSummary={proofsFilterSummary(status, appliedSearch)}
            period={periodQuery}
          />
          <AutoRefreshBar
            isPaused={openKey !== null || search.trim() !== appliedSearch}
            queryKey={DELIVERIES_KEY}
          />
        </div>
      </div>
      {isExporting && (
        <div role="status">
          <p className="page__subtitle">{exportProgressText(exportedCount, knownTotal)}</p>
          {knownTotal !== null && knownTotal > 0 && (
            <ProgressBar
              completed={exportedCount}
              label="Progresso da exportação"
              total={knownTotal}
              valueText={exportProgressText(exportedCount, knownTotal)}
            />
          )}
        </div>
      )}
      {exportFailed && (
        <p className="page__subtitle" role="alert">
          Não foi possível gerar a planilha agora. Tente de novo.
        </p>
      )}
      <ProofExports client={client} />
      {showsDeliveryPanels({ activeFilters, rowCount: all.length }) && (
        <>
          <DeliverySummary
            counters={counters}
            onSelect={(next) => {
              setStatus(next)
              setPage(0)
            }}
            overall={
              serverCounts === undefined ? overallProgress(inPeriod) : completedShare(serverCounts)
            }
            selected={status}
            total={serverCounts?.total ?? inPeriod.length}
          />
          <DeliveriesMapSection
            client={client}
            deliveries={status === 'all' && search === '' ? inPeriod : rows}
            filterLabel={
              status === 'all' && search === ''
                ? null
                : status === 'all'
                  ? 'Notas da busca'
                  : STATUS_LABELS[status]
            }
            now={now}
            onSelect={openFromMap}
            selectedKey={openKey}
          />
          <div className="panel">
            <div className="panel__row toolbar">
              <h2 className="panel__title">Notas</h2>
              <div className="toolbar__actions">
                <Button
                  aria-controls="filters-bar"
                  aria-expanded={filtersOpen}
                  aria-label="Filtros"
                  onClick={() => setFiltersOpen((current) => !current)}
                  type="button"
                  variant="secondary"
                >
                  <Icon name="filter" size="sm" />
                  <CountBadge count={activeFilters} />
                </Button>
                <Button
                  aria-controls="columns-bar"
                  aria-expanded={columnsOpen}
                  aria-label="Colunas"
                  onClick={() => setColumnsOpen((current) => !current)}
                  type="button"
                  variant="secondary"
                >
                  <Icon name="columns" size="sm" />
                </Button>
                <Button
                  aria-busy={isExporting}
                  aria-label={
                    isExporting ? 'Gerando planilha com todas as notas…' : 'Baixar planilha'
                  }
                  disabled={isExporting || periodQuery === null}
                  onClick={() => void download()}
                  type="button"
                  variant="secondary"
                >
                  <Icon name="download" size="sm" />
                </Button>
              </div>
            </div>
            {columnsOpen && (
              <div className="toolbar__actions" id="columns-bar">
                {(Object.keys(COLUMN_LABELS) as DeliveryColumn[]).map((column) => (
                  <Button
                    aria-pressed={!hidden.has(column)}
                    key={column}
                    onClick={() => toggleColumn(column)}
                    type="button"
                    variant="secondary"
                  >
                    {COLUMN_LABELS[column]}
                  </Button>
                ))}
              </div>
            )}
            {filtersOpen && (
              <div className="filters" id="filters-bar">
                <div className="field">
                  <label className="field__label" htmlFor="delivery-search">
                    Buscar nota ou destino
                  </label>
                  <Input
                    id="delivery-search"
                    onChange={(event) => {
                      setSearch(event.target.value)
                      setPage(0)
                    }}
                    placeholder="48213, Franca…"
                    type="search"
                    value={search}
                  />
                </div>
                <div className="field">
                  <span className="field__label">Situação</span>
                  <Select
                    ariaLabel="Situação"
                    onChange={(value) => {
                      setStatus(value as DeliveryStatusFilter)
                      setPage(0)
                    }}
                    options={(Object.keys(STATUS_LABELS) as DeliveryStatusFilter[]).map((key) => ({
                      label: STATUS_LABELS[key],
                      value: key,
                    }))}
                    value={status}
                  />
                </div>
              </div>
            )}
            <div className="filter-summary">
              <FilterPills clearAllLabel="Limpar filtros" onClearAll={clearFilters} pills={pills} />
              <p aria-live="polite" className="filter-summary__count">
                {knownTotal ?? rows.length}
                {knownTotal === null && deliveries.hasNextPage ? '+' : ''}{' '}
                {(knownTotal ?? rows.length) === 1 ? 'nota' : 'notas'}
                {status === 'all' ? '' : ` — ${STATUS_LABELS[status].toLowerCase()}`}
              </p>
            </div>
            {rows.length === 0 ? (
              <p className="page__subtitle">Nenhuma nota com esses filtros.</p>
            ) : (
              <DeliveryTable
                client={client}
                deliveries={rows.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE)}
                hidden={hidden}
                times={serverCounts?.times ?? null}
                now={now}
                onToggle={(accessKey) =>
                  setOpenKey((current) => (current === accessKey ? null : accessKey))
                }
                openKey={openKey}
              />
            )}
            {rows.length > 0 && (
              <nav aria-label="Paginação das notas" className="pager">
                <span className="pager__info">
                  {page * ROWS_PER_PAGE + 1}–{Math.min((page + 1) * ROWS_PER_PAGE, rows.length)} de{' '}
                  {knownTotal ?? rows.length}
                  {knownTotal === null && deliveries.hasNextPage ? '+' : ''}
                </span>
                <Button
                  disabled={page === 0}
                  onClick={() => setPage(0)}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  Primeira
                </Button>
                <Button
                  disabled={page === 0}
                  onClick={() => setPage((current) => current - 1)}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  Anterior
                </Button>
                <span className="pager__page">
                  Página {page + 1} de {pageCount}
                  {isPageCountExact ? '' : '+'}
                </span>
                <Button
                  disabled={deliveries.isFetchingNextPage || page + 1 >= pageCount}
                  onClick={() => void goToPage(page + 1)}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  {deliveries.isFetchingNextPage ? 'Carregando…' : 'Próxima'}
                </Button>
                <Button
                  disabled={deliveries.isFetchingNextPage || page + 1 >= pageCount}
                  onClick={() => void goToPage(Number.MAX_SAFE_INTEGER)}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  Última
                </Button>
              </nav>
            )}
          </div>
        </>
      )}
    </section>
  )
}
