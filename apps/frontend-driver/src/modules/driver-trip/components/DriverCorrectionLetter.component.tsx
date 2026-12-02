/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Tooltip } from '@/components/ui/tooltip'
import clientEmailStyles from '@/modules/client-email/styles/clientEmail.module.css'
import { useBackButtonClose } from '@/modules/shared/useBackButtonClose.hook'
import { useModalDialog } from '@/modules/shared/useModalDialog.hook'

import {
  openDriverPendingTab,
  type DriverPendingTab,
  shareDriverBlobs,
  showDriverBlobInPendingTab,
} from '../shared/driverFileShare.service'
import {
  DriverTripRequestError,
  getDriverTripClient,
  type DriverTripDocumentFile,
} from '../shared/driverTripClient.service'
import type {
  DriverCorrectionLetterDetail,
  DriverCorrectionLetterSummary,
} from '../shared/driverTrip.types'
import styles from '../styles/driverTrip.module.css'

const NOT_FOUND_CODE = 'NFE_CORRECTION_LETTER_NOT_FOUND'

type LetterErrorKey = 'failed' | 'notFound' | 'offline'
type LetterActionMessageKey = LetterErrorKey | 'popupBlocked'

type LetterState =
  | Readonly<{ kind: 'error'; errorKey: LetterErrorKey }>
  | Readonly<{ kind: 'loaded'; detail: DriverCorrectionLetterDetail }>
  | Readonly<{ kind: 'loading' }>

export function resolveCorrectionLetterErrorKey(error: unknown): LetterErrorKey {
  if (!(error instanceof DriverTripRequestError)) return 'failed'
  if (error.isOffline) return 'offline'
  return error.code === NOT_FOUND_CODE ? 'notFound' : 'failed'
}

export function formatCorrectionLetterDate(at: string): string {
  return new Date(at).toLocaleString('pt-BR', {
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

/** Spec 350: o selo da nota que tem carta de correção — ícone com nome acessível e dica, sem depender de cor. */
export function DriverCorrectionLetterBadge({
  summary,
}: Readonly<{ summary: DriverCorrectionLetterSummary | undefined }>) {
  const { t } = useTranslation('driverTrip')
  if (summary === undefined) return null
  return (
    <Tooltip label={t('correctionLetter.badgeHint', { sequence: summary.sequence })}>
      <span className={styles.correctionLetterBadge} data-correction-letter-badge="">
        <Icon aria-hidden="true" name="document" size="sm" />
        {t('correctionLetter.badge')}
      </span>
    </Tooltip>
  )
}

/** Spec 350: a entrada "Carta de correção" da nota; só existe quando o retrato trouxe a carta. */
export function DriverCorrectionLetterEntry({
  documentId,
  noteLabel,
  summary,
}: Readonly<{
  documentId: string
  noteLabel: string
  summary: DriverCorrectionLetterSummary | undefined
}>) {
  const { t } = useTranslation('driverTrip')
  const [isOpen, setOpen] = useState(false)
  if (summary === undefined) return null
  return (
    <div className={styles.correctionLetterEntry}>
      <Button
        aria-label={t('correctionLetter.entryAria', { note: noteLabel })}
        onClick={() => setOpen(true)}
        type="button"
        variant="secondary"
      >
        <Icon aria-hidden="true" name="document" size="sm" />
        <span>{t('correctionLetter.entry')}</span>
      </Button>
      {isOpen
        ? createPortal(
            <DriverCorrectionLetterSheet
              documentId={documentId}
              noteLabel={noteLabel}
              onClose={() => setOpen(false)}
            />,
            document.body,
          )
        : null}
    </div>
  )
}

function DriverCorrectionLetterSheet({
  documentId,
  noteLabel,
  onClose,
}: Readonly<{ documentId: string; noteLabel: string; onClose: () => void }>) {
  const { t } = useTranslation('driverTrip')
  const titleId = useId()
  const { dialogRef, handleKeyDown } = useModalDialog({ isOpen: true, onClose })
  useBackButtonClose(onClose)
  const [state, setState] = useState<LetterState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [isWorking, setWorking] = useState(false)
  const [actionError, setActionError] = useState<LetterActionMessageKey | undefined>(undefined)

  useEffect(() => {
    let isCurrent = true
    setState({ kind: 'loading' })
    getDriverTripClient()
      .readCorrectionLetter(documentId)
      .then((detail) => {
        if (isCurrent) setState({ detail, kind: 'loaded' })
      })
      .catch((error: unknown) => {
        if (isCurrent) setState({ errorKey: resolveCorrectionLetterErrorKey(error), kind: 'error' })
      })
    return () => {
      isCurrent = false
    }
  }, [documentId, attempt])

  async function runAction(
    action: (file: DriverTripDocumentFile) => Promise<void>,
    pendingTab?: DriverPendingTab,
  ): Promise<void> {
    if (isWorking) {
      pendingTab?.close()
      return
    }
    setWorking(true)
    setActionError(undefined)
    try {
      await action(await getDriverTripClient().readCorrectionLetterPdf(documentId))
    } catch (error) {
      pendingTab?.close()
      setActionError(resolveCorrectionLetterErrorKey(error))
    } finally {
      setWorking(false)
    }
  }

  function handleView(): Promise<void> {
    const pendingTab = openDriverPendingTab()
    return runAction(async (file) => {
      if (pendingTab !== undefined) {
        showDriverBlobInPendingTab({ blob: file.blob, tab: pendingTab })
        return
      }
      setActionError('popupBlocked')
      await shareDriverBlobs({
        files: [file],
        title: t('correctionLetter.shareTitle', { note: noteLabel }),
      })
    }, pendingTab)
  }

  function handleShare(): Promise<void> {
    return runAction(async (file) => {
      await shareDriverBlobs({
        files: [file],
        title: t('correctionLetter.shareTitle', { note: noteLabel }),
      })
    })
  }

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className={clientEmailStyles.backdrop}
      onClick={onClose}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
      role="dialog"
      tabIndex={-1}
    >
      <div className={clientEmailStyles.sheet} onClick={(event) => event.stopPropagation()}>
        <header className={clientEmailStyles.sheetHeader}>
          <h2 className={clientEmailStyles.sheetTitle} id={titleId}>
            {t('correctionLetter.sheetTitle', { note: noteLabel })}
          </h2>
          <button
            aria-label={t('correctionLetter.close')}
            className={clientEmailStyles.sheetClose}
            onClick={onClose}
            type="button"
          >
            <Icon aria-hidden="true" name="close" />
          </button>
        </header>
        {state.kind === 'loading' ? (
          <p aria-live="polite" className={clientEmailStyles.note} role="status">
            {t('correctionLetter.loading')}
          </p>
        ) : null}
        {state.kind === 'error' ? (
          <p className={clientEmailStyles.error} role="alert">
            {t(`correctionLetter.error.${state.errorKey}`)}{' '}
            {state.errorKey === 'notFound' ? null : (
              <button
                className={styles.correctionLetterRetry}
                onClick={() => setAttempt((current) => current + 1)}
                type="button"
              >
                {t('correctionLetter.retry')}
              </button>
            )}
          </p>
        ) : null}
        {state.kind === 'loaded' ? (
          <>
            <dl className={styles.correctionLetterFacts}>
              <dt>{t('correctionLetter.sequence')}</dt>
              <dd>{state.detail.sequence}</dd>
              <dt>{t('correctionLetter.issuedAt')}</dt>
              <dd>{formatCorrectionLetterDate(state.detail.occurredAt)}</dd>
              {state.detail.protocol === null ? null : (
                <>
                  <dt>{t('correctionLetter.protocol')}</dt>
                  <dd>{state.detail.protocol}</dd>
                </>
              )}
              <dt>{t('correctionLetter.text')}</dt>
              <dd className={styles.correctionLetterText}>
                {state.detail.correctionText ?? t('correctionLetter.noText')}
              </dd>
            </dl>
            {actionError === undefined ? null : (
              <p className={clientEmailStyles.error} role="alert">
                {t(`correctionLetter.error.${actionError}`)}
              </p>
            )}
            <div className={styles.correctionLetterActions}>
              <Button
                aria-busy={isWorking}
                disabled={isWorking}
                onClick={() => void handleView()}
                type="button"
              >
                <Icon aria-hidden="true" name="eye" size="sm" />
                {isWorking ? t('correctionLetter.working') : t('correctionLetter.view')}
              </Button>
              <Button
                disabled={isWorking}
                onClick={() => void handleShare()}
                type="button"
                variant="secondary"
              >
                <Icon aria-hidden="true" name="share" size="sm" />
                {t('correctionLetter.share')}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
