/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'

import type { ProofExportRow, ProofExportStatus } from '../shared/proofExport.validation'
import { isProofExportRetryable } from '../shared/proofExportPanel.service'
import styles from '../styles/businessCalendar.module.css'

type ProofExportsTableProps = Readonly<{
  onToggle: (id: string, checked: boolean) => void
  rows: readonly ProofExportRow[]
  selected: ReadonlySet<string>
}>

const BADGE_VARIANTS: Readonly<
  Record<ProofExportStatus, 'default' | 'info' | 'secondary' | 'success' | 'warning'>
> = {
  expired: 'secondary',
  failed: 'warning',
  generating: 'info',
  pending: 'info',
  ready: 'success',
}

function formatDateTime(value: string | null): string {
  if (value === null) return '—'
  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('pt-BR', { hour12: false })
}

/** Zebrada pelo molde da casa; a seleção só liga o que o servidor aceitaria reprocessar. */
export function ProofExportsTable({ onToggle, rows, selected }: ProofExportsTableProps) {
  const { t } = useTranslation('companySettings')

  return (
    <div
      aria-label={t('proofExports.table.region')}
      className={styles.tableScroll}
      role="region"
      tabIndex={0}
    >
      <table className={`${styles.table} ${styles.stacked}`}>
        <thead>
          <tr>
            <th scope="col">
              <span className={styles.srOnly}>{t('proofExports.table.select')}</span>
            </th>
            <th scope="col">{t('proofExports.table.requestedAt')}</th>
            <th scope="col">{t('proofExports.table.contractor')}</th>
            <th scope="col">{t('proofExports.table.requester')}</th>
            <th scope="col">{t('proofExports.table.status')}</th>
            <th scope="col">{t('proofExports.table.proofCount')}</th>
            <th scope="col">{t('proofExports.table.reason')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td data-label={t('proofExports.table.select')}>
                <Checkbox
                  ariaLabel={t('proofExports.table.select')}
                  checked={selected.has(row.id)}
                  disabled={!isProofExportRetryable(row)}
                  onChange={(checked) => onToggle(row.id, checked)}
                />
              </td>
              <td data-label={t('proofExports.table.requestedAt')}>
                {formatDateTime(row.createdAt)}
              </td>
              <td data-label={t('proofExports.table.contractor')}>{row.contractorNames ?? '—'}</td>
              <td data-label={t('proofExports.table.requester')}>{row.requesterName ?? '—'}</td>
              <td data-label={t('proofExports.table.status')}>
                <Badge variant={BADGE_VARIANTS[row.status]}>
                  {t(`proofExports.statusValue.${row.status}`)}
                </Badge>
              </td>
              <td data-label={t('proofExports.table.proofCount')}>{row.proofCount}</td>
              <td data-label={t('proofExports.table.reason')}>
                {row.status === 'failed'
                  ? t(`proofExports.failure.${row.failureCode ?? 'UNKNOWN'}`, {
                      defaultValue: t('proofExports.failure.UNKNOWN'),
                    })
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
