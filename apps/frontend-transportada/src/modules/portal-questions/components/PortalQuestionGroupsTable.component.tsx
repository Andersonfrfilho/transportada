/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

import type { PortalQuestionGroup } from '../shared/portalQuestions.types'
import { formatPortalQuestionDateTime } from '../shared/portalQuestionsExport.service'
import styles from '../styles/portalQuestions.module.css'

type PortalQuestionGroupsTableProps = Readonly<{
  groups: readonly PortalQuestionGroup[]
  onAnswer: (group: PortalQuestionGroup) => void
  onToggle: (signature: string, checked: boolean) => void
  selected: ReadonlySet<string>
}>

/** Perguntas parecidas numa linha: a equipe responde a uma e a resposta vale para todas as pendentes do grupo. */
export function PortalQuestionGroupsTable({
  groups,
  onAnswer,
  onToggle,
  selected,
}: PortalQuestionGroupsTableProps) {
  const { t } = useTranslation('portalQuestions')

  return (
    <div aria-label={t('groups.region')} className={styles.tableScroll} role="region" tabIndex={0}>
      <table className={`${styles.table} ${styles.stacked}`}>
        <thead>
          <tr>
            <th scope="col">
              <span className={styles.srOnly}>{t('table.select')}</span>
            </th>
            <th scope="col">{t('groups.sampleText')}</th>
            <th scope="col">{t('groups.count')}</th>
            <th scope="col">{t('groups.pendingCount')}</th>
            <th scope="col">{t('groups.firstAskedAt')}</th>
            <th scope="col">{t('groups.lastAskedAt')}</th>
            <th scope="col">
              <span className={styles.srOnly}>{t('table.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.signature}>
              <td data-label={t('table.select')}>
                <Checkbox
                  ariaLabel={t('table.select')}
                  checked={selected.has(group.signature)}
                  disabled={group.pendingCount === 0}
                  onChange={(checked) => onToggle(group.signature, checked)}
                />
              </td>
              <td data-label={t('groups.sampleText')}>{group.sampleText}</td>
              <td data-label={t('groups.count')}>{group.count}</td>
              <td data-label={t('groups.pendingCount')}>{group.pendingCount}</td>
              <td data-label={t('groups.firstAskedAt')}>
                {formatPortalQuestionDateTime(group.firstAskedAt)}
              </td>
              <td data-label={t('groups.lastAskedAt')}>
                {formatPortalQuestionDateTime(group.lastAskedAt)}
              </td>
              <td data-label={t('table.actions')}>
                {group.pendingCount > 0 ? (
                  <Button onClick={() => onAnswer(group)} type="button" variant="secondary">
                    {t('groups.answer', { count: group.pendingCount })}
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
