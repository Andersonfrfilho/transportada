/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useModalDialog } from '@/modules/shared/useModalDialog.hook'

import {
  PORTAL_QUESTION_ANSWER_MAX_LENGTH,
  PORTAL_QUESTION_NOTE_MAX_LENGTH,
} from '../shared/portalQuestions.types'
import styles from '../styles/portalQuestions.module.css'

export type PortalQuestionAction = Readonly<{
  ids: readonly string[]
  kind: 'answer' | 'automate'
  sampleText: string
}>

type PortalQuestionActionDialogProps = Readonly<{
  action: PortalQuestionAction
  isBusy: boolean
  onCancel: () => void
  onConfirm: (text: string) => void
}>

/** Responder ou registrar a nota de automação: o mesmo diálogo, o mesmo teto e a mesma contagem de pendentes. */
export function PortalQuestionActionDialog({
  action,
  isBusy,
  onCancel,
  onConfirm,
}: PortalQuestionActionDialogProps) {
  const { t } = useTranslation('portalQuestions')
  const titleId = useId()
  const fieldId = useId()
  const [text, setText] = useState('')
  const { dialogRef, handleKeyDown } = useModalDialog({ isOpen: true, onClose: onCancel })
  const maxLength =
    action.kind === 'answer' ? PORTAL_QUESTION_ANSWER_MAX_LENGTH : PORTAL_QUESTION_NOTE_MAX_LENGTH
  const canConfirm = text.trim() !== '' && !isBusy

  return createPortal(
    <div className={styles.overlay} onKeyDown={handleKeyDown} role="presentation">
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className={styles.dialog}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className={styles.dialogHeader}>
          <h2 id={titleId}>{t(`dialog.${action.kind}.title`, { count: action.ids.length })}</h2>
        </header>
        <p className={styles.quote}>{action.sampleText}</p>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor={fieldId}>
            {t(`dialog.${action.kind}.label`)}
          </label>
          <textarea
            className={styles.textarea}
            id={fieldId}
            maxLength={maxLength}
            onChange={(event) => setText(event.target.value)}
            rows={6}
            value={text}
          />
          <p className={styles.hint}>
            {t('dialog.counter', { current: text.length, max: maxLength })}
          </p>
        </div>
        <footer className={styles.dialogFooter}>
          <Button disabled={isBusy} onClick={onCancel} type="button" variant="ghost">
            {t('dialog.cancel')}
          </Button>
          <Button disabled={!canConfirm} onClick={() => onConfirm(text.trim())} type="button">
            {isBusy ? t('dialog.sending') : t(`dialog.${action.kind}.confirm`)}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
