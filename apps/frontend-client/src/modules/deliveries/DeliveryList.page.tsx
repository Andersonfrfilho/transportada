/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo, useState } from 'react'

import { DeliverySummary } from './DeliverySummary.component'
import { DeliveryTable } from './DeliveryTable.component'
import type { DeliveryColumn } from './DeliveryTable.component'
import { CloseIcon, ColumnsIcon, DownloadIcon, FilterIcon } from './Icons.component'
import { useDeliveries } from './queries/portal.query'
import {
  PAGE_SIZE,
  countDeliveries,
  filterByIssuedPeriod,
  matchesSearch,
  matchesStatus,
  overallProgress,
  sortDeliveries,
} from './shared/deliveryList.service'
import type { DeliveryPeriodFilter, DeliveryStatusFilter } from './shared/deliveryList.service'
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

const PERIOD_LABELS: Record<DeliveryPeriodFilter, string> = {
  '7': 'Últimos 7 dias',
  '30': 'Últimos 30 dias',
  '90': 'Últimos 90 dias',
  all: 'Todo o período',
}

const COLUMN_LABELS: Record<DeliveryColumn, string> = {
  eta: 'Previsão',
  progress: 'Andamento',
  status: 'Situação',
}

type DeliveryListPageProps = Readonly<{ client: PortalClient }>

export function DeliveryListPage({ client }: DeliveryListPageProps) {
  const deliveries = useDeliveries(client)
  const [status, setStatus] = useState<DeliveryStatusFilter>('all')
  const [period, setPeriod] = useState<DeliveryPeriodFilter>('all')
  const [search, setSearch] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [hidden, setHidden] = useState<ReadonlySet<DeliveryColumn>>(new Set())
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const now = useMemo(() => new Date(), [deliveries.dataUpdatedAt])

  const inPeriod = useMemo(
    () => filterByIssuedPeriod(deliveries.data ?? [], period, now),
    [deliveries.data, period, now],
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
        <p className="page__subtitle">Não foi possível carregar suas entregas agora.</p>
        <button onClick={() => void deliveries.refetch()} type="button">
          Tentar de novo
        </button>
      </section>
    )
  }

  const all = deliveries.data ?? []
  const activeFilters = Number(status !== 'all') + Number(period !== 'all') + Number(search !== '')

  function clearFilters() {
    setStatus('all')
    setPeriod('all')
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
      <p className="page__subtitle">
        {all.length === 0
          ? 'Nenhuma nota sua chegou à transportadora ainda.'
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
                <button
                  aria-controls="filters-bar"
                  aria-expanded={filtersOpen}
                  aria-label="Filtros"
                  className={`button-icon${activeFilters > 0 ? '' : ' secondary'}`}
                  onClick={() => setFiltersOpen((current) => !current)}
                  type="button"
                >
                  <FilterIcon />
                  {activeFilters > 0 && <span>{activeFilters}</span>}
                </button>
                <div className="menu">
                  <button
                    aria-controls="columns-menu"
                    aria-expanded={columnsOpen}
                    aria-label="Colunas"
                    className="secondary button-icon"
                    onClick={() => setColumnsOpen((current) => !current)}
                    type="button"
                  >
                    <ColumnsIcon />
                  </button>
                  {columnsOpen && (
                    <fieldset
                      className="menu__panel"
                      id="columns-menu"
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setColumnsOpen(false)
                      }}
                    >
                      <legend className="visually-hidden">Colunas visíveis</legend>
                      {(Object.keys(COLUMN_LABELS) as DeliveryColumn[]).map((column) => (
                        <label className="check" key={column}>
                          <input
                            checked={!hidden.has(column)}
                            onChange={() => toggleColumn(column)}
                            type="checkbox"
                          />
                          {COLUMN_LABELS[column]}
                        </label>
                      ))}
                    </fieldset>
                  )}
                </div>
                <button
                  aria-label="Baixar planilha"
                  className="secondary button-icon"
                  onClick={download}
                  type="button"
                >
                  <DownloadIcon />
                </button>
              </div>
            </div>
            {filtersOpen && (
              <div className="filters" id="filters-bar">
                <label className="field">
                  <span className="panel__label">Buscar nota ou destino</span>
                  <input
                    onChange={(event) => {
                      setSearch(event.target.value)
                      setVisible(PAGE_SIZE)
                    }}
                    placeholder="48213, Franca…"
                    type="search"
                    value={search}
                  />
                </label>
                <label className="field">
                  <span className="panel__label">Situação</span>
                  <select
                    onChange={(event) => {
                      setStatus(event.target.value as DeliveryStatusFilter)
                      setVisible(PAGE_SIZE)
                    }}
                    value={status}
                  >
                    {(Object.keys(STATUS_LABELS) as DeliveryStatusFilter[]).map((key) => (
                      <option key={key} value={key}>
                        {STATUS_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="panel__label">Período</span>
                  <select
                    onChange={(event) => {
                      setPeriod(event.target.value as DeliveryPeriodFilter)
                      setVisible(PAGE_SIZE)
                    }}
                    value={period}
                  >
                    {(Object.keys(PERIOD_LABELS) as DeliveryPeriodFilter[]).map((key) => (
                      <option key={key} value={key}>
                        {PERIOD_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {activeFilters > 0 && (
              <div className="chips">
                {status !== 'all' && (
                  <button
                    className="chip"
                    onClick={() => {
                      setStatus('all')
                      setVisible(PAGE_SIZE)
                    }}
                    type="button"
                  >
                    <span className="chip__key">Situação</span> {STATUS_LABELS[status]}
                    <CloseIcon />
                  </button>
                )}
                {period !== 'all' && (
                  <button
                    className="chip"
                    onClick={() => {
                      setPeriod('all')
                      setVisible(PAGE_SIZE)
                    }}
                    type="button"
                  >
                    <span className="chip__key">Período</span> {PERIOD_LABELS[period]}
                    <CloseIcon />
                  </button>
                )}
                {search !== '' && (
                  <button
                    className="chip"
                    onClick={() => {
                      setSearch('')
                      setVisible(PAGE_SIZE)
                    }}
                    type="button"
                  >
                    <span className="chip__key">Busca</span> {search}
                    <CloseIcon />
                  </button>
                )}
                <button className="chip chip--clear" onClick={clearFilters} type="button">
                  Limpar filtros
                </button>
              </div>
            )}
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
            {rows.length > visible && (
              <button
                className="secondary"
                onClick={() => setVisible((current) => current + PAGE_SIZE)}
                type="button"
              >
                Mostrar mais ({rows.length - visible})
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
