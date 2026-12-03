/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T1.7: os PDFs de comprovantes que os contratantes pediram no portal, com o estado de cada um e o
 * reprocesso em massa. Painel autocontido, só com `settings.manage`.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Icon } from '@/components/ui/icon'
import { Select } from '@/components/ui/select'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'

import { useProofExportsQuery, useRetryProofExportsMutation } from '../hooks/useProofExports.hook'
import { PROOF_EXPORT_STATUSES, type ProofExportRetryItem } from '../shared/proofExport.validation'
import type { ProofExportListQuery } from '../shared/proofExportClient.service'
import {
  PROOF_EXPORT_PAGE_SIZE,
  proofExportPageCount,
  summarizeProofExportRetries,
} from '../shared/proofExportPanel.service'
import styles from '../styles/businessCalendar.module.css'
import { ProofExportsTable } from './ProofExportsTable.component'

export type ProofExportsPanelProps = Readonly<{
  /** `settings.manage`: sem ela a seção não aparece e a consulta não sobe (a API recusaria). */
  canManage: boolean
}>

const INITIAL_QUERY: ProofExportListQuery = {
  from: '',
  page: 1,
  perPage: PROOF_EXPORT_PAGE_SIZE,
  status: '',
  to: '',
}

export function ProofExportsPanel({ canManage }: ProofExportsPanelProps) {
  const { t } = useTranslation('companySettings')
  const titleId = useId()
  const [query, setQuery] = useState<ProofExportListQuery>(INITIAL_QUERY)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [summary, setSummary] = useState<readonly ProofExportRetryItem[] | null>(null)
  const list = useProofExportsQuery({ enabled: canManage, query })
  const retry = useRetryProofExportsMutation()

  if (!canManage) return null

  function change(patch: Partial<ProofExportListQuery>): void {
    setQuery((current) => ({ ...current, page: 1, ...patch }))
    setSelected(new Set())
  }

  function toggle(id: string, checked: boolean): void {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function retrySelected(): void {
    retry.mutate([...selected], {
      onSuccess: (items) => {
        setSummary(items)
        setSelected(new Set())
      },
    })
  }

  const page = list.data
  const pageCount = page === undefined ? 1 : proofExportPageCount(page.total, page.perPage)
  const counts = summary === null ? null : summarizeProofExportRetries(summary)
  const calendar = {
    chooseYearLabel: t('proofExports.datePicker.chooseYear'),
    clearLabel: t('proofExports.datePicker.clear'),
    nextMonthLabel: t('proofExports.datePicker.next'),
    openCalendarLabel: t('proofExports.datePicker.open'),
    placeholder: t('proofExports.datePicker.placeholder'),
    previousMonthLabel: t('proofExports.datePicker.previous'),
  }

  return (
    <section aria-labelledby={titleId} className={styles.panel}>
      <div className={styles.panelHeading}>
        <h2 id={titleId}>{t('proofExports.title')}</h2>
        <p className={styles.hint}>{t('proofExports.subtitle')}</p>
      </div>

      <div className={styles.filters}>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('proofExports.filter.status')}</span>
          <Select
            ariaLabel={t('proofExports.filter.status')}
            onChange={(value) => change({ status: value as ProofExportListQuery['status'] })}
            options={[
              { label: t('proofExports.filter.allStatuses'), value: '' },
              ...PROOF_EXPORT_STATUSES.map((status) => ({
                label: t(`proofExports.statusValue.${status}`),
                value: status,
              })),
            ]}
            value={query.status}
          />
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('proofExports.filter.from')}</span>
          <DatePicker
            {...calendar}
            ariaLabel={t('proofExports.filter.from')}
            onChange={(value) => change({ from: value })}
            value={query.from}
          />
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('proofExports.filter.to')}</span>
          <DatePicker
            {...calendar}
            ariaLabel={t('proofExports.filter.to')}
            onChange={(value) => change({ to: value })}
            value={query.to}
          />
        </div>
      </div>

      {list.isPending ? (
        <SkeletonGroup label={t('proofExports.loading')}>
          <Skeleton height="2rem" width="60%" />
        </SkeletonGroup>
      ) : null}
      {list.isError ? (
        <div className={styles.block}>
          <p className={styles.hint} role="alert">
            {t('proofExports.error')}
          </p>
          <Button onClick={() => void list.refetch()} type="button" variant="secondary">
            <Icon name="refresh" />
            {t('proofExports.retryLoad')}
          </Button>
        </div>
      ) : null}

      {page === undefined ? null : (
        <section className={styles.block}>
          <p className={styles.resultCount}>{t('proofExports.total', { count: page.total })}</p>
          {page.rows.length === 0 ? (
            <p className={styles.hint}>{t('proofExports.empty')}</p>
          ) : (
            <ProofExportsTable onToggle={toggle} rows={page.rows} selected={selected} />
          )}
          <div className={styles.actions}>
            <Button
              disabled={selected.size === 0 || retry.isPending}
              onClick={retrySelected}
              type="button"
            >
              {t('proofExports.retrySelected', { count: selected.size })}
            </Button>
          </div>
          {retry.isError ? (
            <p className={styles.hint} role="alert">
              {t('proofExports.retryError')}
            </p>
          ) : null}
          {counts === null ? null : (
            <p className={styles.hint} role="status">
              {t('proofExports.retrySummary', {
                notFound: counts.not_found,
                notRetryable: counts.not_retryable,
                requeued: counts.requeued,
              })}
            </p>
          )}
          {pageCount <= 1 ? null : (
            <nav
              aria-label={t('proofExports.pageOf', { count: pageCount, page: query.page })}
              className={styles.pagination}
            >
              <Button
                disabled={query.page <= 1}
                onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}
                type="button"
                variant="ghost"
              >
                <Icon name="page-previous" />
                {t('proofExports.previousPage')}
              </Button>
              <p>{t('proofExports.pageOf', { count: pageCount, page: query.page })}</p>
              <Button
                disabled={query.page >= pageCount}
                onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
                type="button"
                variant="ghost"
              >
                {t('proofExports.nextPage')}
                <Icon name="page-next" />
              </Button>
            </nav>
          )}
        </section>
      )}
    </section>
  )
}
