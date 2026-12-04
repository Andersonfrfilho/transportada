/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { DatePicker } from '@/components/ui/date-picker'
import { Select } from '@/components/ui/select'

import type { PortalQuestionsFilter } from '../shared/portalQuestionsClient.service'
import {
  PORTAL_QUESTION_STATUSES,
  PORTAL_QUESTION_VIEWS,
  type PortalQuestionView,
} from '../shared/portalQuestions.types'
import styles from '../styles/portalQuestions.module.css'

type PortalQuestionsFiltersProps = Readonly<{
  filter: PortalQuestionsFilter
  onChange: (patch: Partial<PortalQuestionsFilter>) => void
  onViewChange: (view: PortalQuestionView) => void
  view: PortalQuestionView
}>

/** Busca primeiro, à esquerda; depois situação, período e a visão (lista ou agrupadas). */
export function PortalQuestionsFilters({
  filter,
  onChange,
  onViewChange,
  view,
}: PortalQuestionsFiltersProps) {
  const { t } = useTranslation('portalQuestions')
  const calendar = {
    chooseYearLabel: t('datePicker.chooseYear'),
    clearLabel: t('datePicker.clear'),
    nextMonthLabel: t('datePicker.next'),
    openCalendarLabel: t('datePicker.open'),
    placeholder: t('datePicker.placeholder'),
    previousMonthLabel: t('datePicker.previous'),
  }

  return (
    <div className={styles.filters}>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>{t('filter.search')}</span>
        <input
          className={styles.input}
          maxLength={100}
          onChange={(event) => onChange({ search: event.target.value })}
          placeholder={t('filter.searchPlaceholder')}
          type="search"
          value={filter.search}
        />
      </label>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('filter.status')}</span>
        <Select
          ariaLabel={t('filter.status')}
          onChange={(value) => onChange({ status: value as PortalQuestionsFilter['status'] })}
          options={[
            { label: t('filter.allStatuses'), value: '' },
            ...PORTAL_QUESTION_STATUSES.map((status) => ({
              label: t(`statusValue.${status}`),
              value: status,
            })),
          ]}
          value={filter.status}
        />
      </div>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('filter.from')}</span>
        <DatePicker
          {...calendar}
          ariaLabel={t('filter.from')}
          onChange={(value) => onChange({ from: value })}
          value={filter.from}
        />
      </div>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('filter.to')}</span>
        <DatePicker
          {...calendar}
          ariaLabel={t('filter.to')}
          onChange={(value) => onChange({ to: value })}
          value={filter.to}
        />
      </div>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('filter.view')}</span>
        <Select
          ariaLabel={t('filter.view')}
          onChange={(value) => onViewChange(value === 'groups' ? 'groups' : 'questions')}
          options={PORTAL_QUESTION_VIEWS.map((option) => ({
            label: t(`view.${option}`),
            value: option,
          }))}
          value={view}
        />
      </div>
    </div>
  )
}
