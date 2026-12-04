/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toPeriodQuery } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { ContractorNotBound } from '@/modules/shared/ContractorNotBound.component'
import { PeriodSelector } from '@/modules/shared/PeriodSelector.component'
import { PortalRequestError } from '@/modules/shared/portalClient.service'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type {
  PortalFeatures,
  ServedRecipientSortKey,
  SortDirection,
} from '@/modules/shared/recommendation.types'
import { CoverageCities } from './CoverageCities.component'
import { RecipientsExportButtons } from './RecipientsExportButtons.component'
import { RecipientsMap } from './RecipientsMap.component'
import { ServedRecipientsTable } from './ServedRecipientsTable.component'
import { RECIPIENTS_PER_PAGE } from './recommendation.service'
import { useCoverageCities, useServedRecipients } from './queries/recommendation.query'

const NOT_BOUND_CODE = 'CONTRACTOR_NOT_BOUND'
const SEARCH_DELAY_MS = 350

type RecommendationsPageProps = Readonly<{
  client: PortalClient
  features: PortalFeatures
  onPeriodChange: (period: DeliveryPeriod) => void
  period: DeliveryPeriod
}>

/** Spec 354 B1/B2: os clientes que a transportada atende para o contratante e, ao lado, onde mais ela chega. */
export function RecommendationsPage({
  client,
  features,
  onPeriodChange,
  period,
}: RecommendationsPageProps) {
  const periodQuery = toPeriodQuery(period, new Date())
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [onlyInactive, setOnlyInactive] = useState(false)
  const [sort, setSort] = useState<ServedRecipientSortKey>('lastOrderAt')
  const [direction, setDirection] = useState<SortDirection>('asc')
  const [page, setPage] = useState(1)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(search.trim())
      setPage(1)
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search])
  const query = {
    direction,
    onlyInactive,
    page,
    perPage: RECIPIENTS_PER_PAGE,
    search: appliedSearch,
    sort,
  }
  const recipients = useServedRecipients(client, { period: periodQuery, query })
  const coverage = useCoverageCities(client, { enabled: features.coverageCitiesEnabled })
  const rows = recipients.data?.rows ?? []
  const total = recipients.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / RECIPIENTS_PER_PAGE))

  function handleSort(key: ServedRecipientSortKey) {
    setDirection(key === sort && direction === 'asc' ? 'desc' : 'asc')
    setSort(key)
    setPage(1)
  }

  if (recipients.error instanceof PortalRequestError && recipients.error.code === NOT_BOUND_CODE) {
    return <ContractorNotBound title="Recomendações" />
  }

  return (
    <section className="page">
      <h1 className="page__title">Recomendações</h1>
      <p className="page__subtitle">
        Seus clientes atendidos pela transportadora. Quem está há mais de{' '}
        {features.inactiveRecipientDays} dias sem pedir aparece como inativo.
      </p>
      <PeriodSelector isValid={periodQuery !== null} onChange={onPeriodChange} period={period} />
      <div className="filters">
        <div className="field">
          <label className="field__label" htmlFor="recipient-search">
            Buscar cliente
          </label>
          <Input
            id="recipient-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nome ou cidade"
            type="search"
            value={search}
          />
        </div>
        <Button
          aria-pressed={onlyInactive}
          onClick={() => {
            setOnlyInactive((current) => !current)
            setPage(1)
          }}
          type="button"
          variant={onlyInactive ? 'default' : 'secondary'}
        >
          Só inativos
        </Button>
        <RecipientsExportButtons
          client={client}
          page={rows}
          period={periodQuery}
          query={query}
          total={total}
        />
      </div>
      {recipients.error !== null && (
        <p className="map-panel__empty">Não foi possível carregar os clientes agora.</p>
      )}
      {recipients.isLoading && <p aria-busy="true">Carregando os clientes…</p>}
      {recipients.data !== undefined && (
        <>
          <RecipientsMap onSelect={setSelectedIndex} rows={rows} selectedIndex={selectedIndex} />
          <p aria-live="polite" className="filter-summary__count">
            {total} {total === 1 ? 'cliente' : 'clientes'}
          </p>
          {rows.length === 0 ? (
            <p className="page__subtitle">Nenhum cliente com esses filtros.</p>
          ) : (
            <ServedRecipientsTable
              direction={direction}
              onSelect={setSelectedIndex}
              onSort={handleSort}
              rows={rows}
              selectedIndex={selectedIndex}
              sort={sort}
            />
          )}
          {rows.length > 0 && (
            <nav aria-label="Paginação dos clientes" className="pager">
              <span className="pager__info">
                {(page - 1) * RECIPIENTS_PER_PAGE + 1}–{Math.min(page * RECIPIENTS_PER_PAGE, total)}{' '}
                de {total}
              </span>
              <Button
                disabled={page === 1}
                onClick={() => setPage((current) => current - 1)}
                size="sm"
                type="button"
                variant="secondary"
              >
                Anterior
              </Button>
              <span className="pager__page">
                Página {page} de {pageCount}
              </span>
              <Button
                disabled={page >= pageCount}
                onClick={() => setPage((current) => current + 1)}
                size="sm"
                type="button"
                variant="secondary"
              >
                Próxima
              </Button>
            </nav>
          )}
        </>
      )}
      {features.coverageCitiesEnabled && (
        <CoverageCities
          cities={coverage.data ?? []}
          hasError={coverage.error !== null}
          isLoading={coverage.isLoading}
        />
      )}
    </section>
  )
}
