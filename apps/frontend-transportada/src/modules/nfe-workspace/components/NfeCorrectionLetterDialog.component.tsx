/* Copyright (c) 2026 Ada Technology. MIT License. */
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { useModalDialog } from '@/modules/shared/useModalDialog.hook'

import type { NfeCorrectionLetterDialogController } from '../hooks/useNfeCorrectionLetterDialog.hook'
import {
  NFE_CORRECTION_LETTER_ERROR,
  type NfeCorrectionLetterSummary,
} from '../shared/nfeCorrectionLetterClient.service'
import styles from '../styles/nfeWorkspace.module.css'

type NfeCorrectionLetterDialogProps = Readonly<{
  controller: NfeCorrectionLetterDialogController
}>

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  hour: '2-digit',
  hour12: false,
  minute: '2-digit',
  month: '2-digit',
  second: '2-digit',
  year: 'numeric',
})

function formatDateTime(value: string): string {
  const moment = new Date(value)
  return Number.isNaN(moment.getTime()) ? value : dateTimeFormatter.format(moment)
}

export function NfeCorrectionLetterDialog({ controller }: NfeCorrectionLetterDialogProps) {
  const { t } = useTranslation('nfeWorkspace')
  const { dialogRef, handleKeyDown } = useModalDialog({
    isOpen: controller.target !== null,
    onClose: controller.close,
  })

  if (controller.target === null) return null

  const isBusy = controller.pendingAction !== null
  const loadErrorKey =
    controller.errorCode === NFE_CORRECTION_LETTER_ERROR.NOT_FOUND
      ? 'documents.correctionLetter.notFound'
      : 'documents.correctionLetter.error'

  function renderBody(summary: NfeCorrectionLetterSummary | null) {
    if (controller.isLoading) {
      return (
        <SkeletonGroup label={t('documents.correctionLetter.loading')}>
          <Skeleton variant="text" width="40%" />
          <Skeleton variant="text" width="70%" />
        </SkeletonGroup>
      )
    }
    if (summary === null) {
      return (
        <div className={styles.cardError} role="alert">
          <p>{t(loadErrorKey)}</p>
          <button className={styles.ghostAction} onClick={controller.retry} type="button">
            {t('documents.correctionLetter.retry')}
          </button>
        </div>
      )
    }
    return (
      <>
        <dl className={styles.eventHistoryMeta}>
          <div>
            <dt>{t('documents.correctionLetter.eventDate')}</dt>
            <dd>
              <time dateTime={summary.occurredAt}>{formatDateTime(summary.occurredAt)}</time>
            </dd>
          </div>
          <div>
            <dt>{t('documents.correctionLetter.protocol')}</dt>
            <dd>{summary.protocol ?? '—'}</dd>
          </div>
        </dl>
        <p className={styles.eventHistoryCorrection}>
          <span>{t('documents.correctionLetter.text')}</span>
          {summary.correctionText ?? t('documents.correctionLetter.textUnavailable')}
        </p>
      </>
    )
  }

  return createPortal(
    <div className={styles.reprocessOverlay} onKeyDown={handleKeyDown} role="presentation">
      <div
        aria-labelledby="nfe-correction-letter-title"
        aria-modal="true"
        className={styles.reprocessDialog}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className={styles.cteEmissionHeader}>
          <div>
            <h2 id="nfe-correction-letter-title">
              {controller.summary === null
                ? t('documents.correctionLetter.title')
                : t('documents.correctionLetter.titleWithSequence', {
                    sequence: controller.summary.sequence,
                  })}
            </h2>
            <p className={styles.eventHistorySubtitle}>
              {t('documents.correctionLetter.subtitle', {
                number: controller.target.number,
                series: controller.target.series,
              })}
            </p>
          </div>
          <button
            aria-label={t('documents.correctionLetter.close')}
            className={styles.iconAction}
            onClick={controller.close}
            type="button"
          >
            <Icon name="close" />
          </button>
        </header>
        {renderBody(controller.summary)}
        {controller.actionErrorCode !== null && (
          <p className={styles.feedbackError} role="alert">
            {t(
              controller.actionErrorCode === NFE_CORRECTION_LETTER_ERROR.NOT_FOUND
                ? 'documents.correctionLetter.notFound'
                : 'documents.correctionLetter.actionError',
            )}
          </p>
        )}
        {controller.isPopupBlocked && (
          <p role="status">{t('documents.correctionLetter.popupBlocked')}</p>
        )}
        <footer className={styles.cteEmissionFooter}>
          <Button
            disabled={controller.summary === null || isBusy}
            onClick={() => void controller.runAction('xml')}
            size="sm"
            type="button"
            variant="ghost"
          >
            <Icon name="download" />
            {controller.pendingAction === 'xml'
              ? t('documents.correctionLetter.pending')
              : t('documents.correctionLetter.downloadXml')}
          </Button>
          <Button
            disabled={controller.summary === null || isBusy}
            onClick={() => void controller.runAction('pdf')}
            size="sm"
            type="button"
          >
            <Icon name="document" />
            {controller.pendingAction === 'pdf'
              ? t('documents.correctionLetter.pending')
              : t('documents.correctionLetter.viewPdf')}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
