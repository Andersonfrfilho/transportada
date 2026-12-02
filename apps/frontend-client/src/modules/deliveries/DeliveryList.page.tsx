/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { CountBadge } from '@/components/ui/count-badge'
import { FilterPills } from '@/components/ui/filter-pills'
import type { FilterPill } from '@/components/ui/filter-pills'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { DeliveriesMapSection } from './DeliveriesMapSection.component'
import { DeliverySummary } from './DeliverySummary.component'
import { DeliveryTable } from './DeliveryTable.component'
import type { DeliveryColumn } from './DeliveryTable.component'
import { useDeliveryPages } from './queries/portal.query'
import {
  PAGE_SIZE,
  countDeliveries,
  matchesSearch,
  matchesStatus,
  overallProgress,
  sortDeliveries,
} from './shared/deliveryList.service'
import type { DeliveryStatusFilter } from './shared/deliveryList.service'
import { toPeriodQuery } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { PeriodSelector } from '@/modules/shared/PeriodSelector.component'
import type { Delivery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { PortalRequestError } from '@/modules/shared/portalClient.service'
import { deliveriesToCsv } from '@/modules/reports/deliveryReport.service'

const NOT_BOUND_CODE = 'CONTRACTOR_NOT_BOUND'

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
  onPeriodChange: (period: DeliveryPeriod) => void
  period: DeliveryPeriod
}>

export function DeliveryListPage({ client, onPeriodChange, period }: DeliveryListPageProps) {
  const periodQuery = toPeriodQuery(period, new Date())
  const deliveries = useDeliveryPages(client, periodQuery)
  const [status, setStatus] = useState<DeliveryStatusFilter>('all')
  const [search, setSearch] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [hidden, setHidden] = useState<ReadonlySet<DeliveryColumn>>(new Set())
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const now = useMemo(() => new Date(), [deliveries.dataUpdatedAt])

  const inPeriod = useMemo(
    () => dedupeByAccessKey(deliveries.data?.pages.flatMap((page) => page.deliveries) ?? []),
    [deliveries.data],
  )
  const counters = useMemo(() => countDeliveries(inPeriod, now), [inPeriod, now])
  const rows = useMemo(
    () =>
      sortDeliveries(
        inPeriod.filter(
          (delivery) => matchesStatus(delivery, status, now) && matchesSearch(delivery, search),
        ),
        now,
      ),
    [inPeriod, status, search, now],
  )

  if (deliveries.isLoading) {
    return (
      <section className="page">
        <h1 className="page__title">Minhas entregas</h1>
        <div className="skeleton" />
        <div className="skeleton" />
        <div className="skeleton" />
      </section>
    )
  }

  /**
   * Conta sem vínculo é o único erro que a tela explica por extenso: a pessoa não tem o que fazer a
   * respeito sozinha, e "não foi possível carregar" a deixaria tentando de novo para sempre.
   */
  if (deliveries.error instanceof PortalRequestError && deliveries.error.code === NOT_BOUND_CODE) {
    return (
      <section className="page">
        <h1 className="page__title">Minhas entregas</h1>
        <p className="page__subtitle">
          Sua conta ainda não está ligada a um CNPJ. Peça à transportadora para vincular o documento
          da sua empresa ao seu acesso.
        </p>
      </section>
    )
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
              setVisible(PAGE_SIZE)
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
              setVisible(PAGE_SIZE)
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
    setVisible(PAGE_SIZE)
  }

  function toggleColumn(column: DeliveryColumn) {
    setHidden((current) => {
      const next = new Set(current)
      if (next.has(column)) next.delete(column)
      else next.add(column)

      return next
    })
  }

  function download() {
    const blob = new Blob(['﻿', deliveriesToCsv(rows)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'minhas-entregas.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="page">
      <h1 className="page__title">Minhas entregas</h1>
      <PeriodSelector isValid={periodQuery !== null} onChange={onPeriodChange} period={period} />
      <p className="page__subtitle">
        {all.length === 0
          ? 'Nenhuma nota sua neste período.'
          : 'Acompanhe as notas que estamos entregando para você. A posição se atualiza sozinha.'}
      </p>
      {all.length > 0 && (
        <>
          <DeliverySummary
            counters={counters}
            onSelect={(next) => {
              setStatus(next)
              setVisible(PAGE_SIZE)
            }}
            overall={overallProgress(inPeriod)}
            selected={status}
            total={inPeriod.length}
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
                  aria-label="Baixar planilha"
                  onClick={download}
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
                      setVisible(PAGE_SIZE)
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
                      setVisible(PAGE_SIZE)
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
            <FilterPills clearAllLabel="Limpar filtros" onClearAll={clearFilters} pills={pills} />
            <p aria-live="polite" className="panel__label">
              {rows.length} {rows.length === 1 ? 'nota' : 'notas'}
              {status === 'all' ? '' : ` — ${STATUS_LABELS[status].toLowerCase()}`}
            </p>
            {rows.length === 0 ? (
              <p className="page__subtitle">Nenhuma nota com esses filtros.</p>
            ) : (
              <DeliveryTable
                client={client}
                deliveries={rows.slice(0, visible)}
                hidden={hidden}
                now={now}
                onToggle={(accessKey) =>
                  setOpenKey((current) => (current === accessKey ? null : accessKey))
                }
                openKey={openKey}
              />
            )}
            {deliveries.hasNextPage && rows.length <= visible && (
              <Button
                disabled={deliveries.isFetchingNextPage}
                onClick={() => void deliveries.fetchNextPage()}
                type="button"
                variant="secondary"
              >
                {deliveries.isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}
              </Button>
            )}
            {rows.length > visible && (
              <Button
                onClick={() => setVisible((current) => current + PAGE_SIZE)}
                type="button"
                variant="secondary"
              >
                Mostrar mais ({rows.length - visible})
              </Button>
            )}
          </div>
          <DeliveriesMapSection
            client={client}
            deliveries={rows}
            onSelect={setOpenKey}
            selectedKey={openKey}
          />
        </>
      )}
    </section>
  )
}
