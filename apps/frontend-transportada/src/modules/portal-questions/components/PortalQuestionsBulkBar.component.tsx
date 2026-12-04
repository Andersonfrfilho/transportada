/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import type { PortalQuestionBulkSummary } from '../shared/portalQuestionsPanel.service'
import styles from '../styles/portalQuestions.module.css'

type PortalQuestionsBulkBarProps = Readonly<{
  hasError: boolean
  isBusy: boolean
  onAnswer: () => void
  onAutomate: () => void
  onDismiss: () => void
  selectedCount: number
  summary: PortalQuestionBulkSummary | null
}>

/** Ações em massa sobre as pendentes selecionadas, com o resumo do que falhou ao fim. */
export function PortalQuestionsBulkBar({
  hasError,
  isBusy,
  onAnswer,
  onAutomate,
  onDismiss,
  selectedCount,
  summary,
}: PortalQuestionsBulkBarProps) {
  const { t } = useTranslation('portalQuestions')
  const isDisabled = selectedCount === 0 || isBusy

  return (
    <>
      <div className={styles.actions}>
        <Button disabled={isDisabled} onClick={onAnswer} type="button">
          {t('bulk.answer', { count: selectedCount })}
        </Button>
        <Button disabled={isDisabled} onClick={onAutomate} type="button" variant="secondary">
          {t('bulk.automate', { count: selectedCount })}
        </Button>
        <Button disabled={isDisabled} onClick={onDismiss} type="button" variant="secondary">
          {t('bulk.dismiss', { count: selectedCount })}
        </Button>
      </div>
      {hasError ? (
        <p className={styles.hint} role="alert">
          {t('bulk.error')}
        </p>
      ) : null}
      {summary === null ? null : (
        <p className={styles.hint} role="status">
          {t('bulk.summary', {
            alreadyHandled: summary.already_handled,
            done: summary.done,
            failed: summary.failed,
            notFound: summary.not_found,
          })}
        </p>
      )}
    </>
  )
}
