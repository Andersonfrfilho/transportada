/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

import type { PortalQuestionRow, PortalQuestionStatus } from '../shared/portalQuestions.types'
import { formatPortalQuestionDateTime } from '../shared/portalQuestionsExport.service'
import { isPortalQuestionPending } from '../shared/portalQuestionsPanel.service'
import styles from '../styles/portalQuestions.module.css'

type PortalQuestionsTableProps = Readonly<{
  onAnswer: (row: PortalQuestionRow) => void
  onToggle: (id: string, checked: boolean) => void
  rows: readonly PortalQuestionRow[]
  selected: ReadonlySet<string>
}>

const BADGE_VARIANTS: Readonly<
  Record<PortalQuestionStatus, 'default' | 'info' | 'secondary' | 'success' | 'warning'>
> = {
  answered: 'success',
  automated: 'info',
  dismissed: 'secondary',
  pending: 'warning',
}

/** Zebrada pelo molde da casa; só a pergunta pendente pode ser selecionada ou respondida. */
export function PortalQuestionsTable({
  onAnswer,
  onToggle,
  rows,
  selected,
}: PortalQuestionsTableProps) {
  const { t } = useTranslation('portalQuestions')

  return (
    <div aria-label={t('table.region')} className={styles.tableScroll} role="region" tabIndex={0}>
      <table className={`${styles.table} ${styles.stacked}`}>
        <thead>
          <tr>
            <th scope="col">
              <span className={styles.srOnly}>{t('table.select')}</span>
            </th>
            <th scope="col">{t('table.askedAt')}</th>
            <th scope="col">{t('table.contractor')}</th>
            <th scope="col">{t('table.asker')}</th>
            <th scope="col">{t('table.text')}</th>
            <th scope="col">{t('table.status')}</th>
            <th scope="col">
              <span className={styles.srOnly}>{t('table.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td data-label={t('table.select')}>
                <Checkbox
                  ariaLabel={t('table.select')}
                  checked={selected.has(row.id)}
                  disabled={!isPortalQuestionPending(row)}
                  onChange={(checked) => onToggle(row.id, checked)}
                />
              </td>
              <td data-label={t('table.askedAt')}>{formatPortalQuestionDateTime(row.askedAt)}</td>
              <td data-label={t('table.contractor')}>{row.contractorName ?? '—'}</td>
              <td data-label={t('table.asker')}>{row.askerName ?? '—'}</td>
              <td data-label={t('table.text')}>{row.text}</td>
              <td data-label={t('table.status')}>
                <Badge variant={BADGE_VARIANTS[row.status]}>{t(`statusValue.${row.status}`)}</Badge>
              </td>
              <td data-label={t('table.actions')}>
                {isPortalQuestionPending(row) ? (
                  <Button onClick={() => onAnswer(row)} type="button" variant="secondary">
                    {t('table.answer')}
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
