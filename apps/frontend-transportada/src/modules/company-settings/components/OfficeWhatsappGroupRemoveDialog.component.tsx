/* Copyright (c) 2026 Ada Technology. MIT License. */
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { useModalDialog } from '@/modules/shared/useModalDialog.hook'

import type { OfficeWhatsappGroup } from '../shared/officeWhatsappGroup.validation'
import styles from '../styles/businessCalendar.module.css'

const TITLE_ID = 'office-whatsapp-group-remove-title'
const BODY_ID = 'office-whatsapp-group-remove-body'

type OfficeWhatsappGroupRemoveDialogProps = Readonly<{
  group: OfficeWhatsappGroup | undefined
  isRemoving: boolean
  onCancel: () => void
  onConfirm: () => void
}>

/** Remover derruba o acesso do grupo na hora: o botão diz o verbo e o objeto, nunca "OK". */
export function OfficeWhatsappGroupRemoveDialog({
  group,
  isRemoving,
  onCancel,
  onConfirm,
}: OfficeWhatsappGroupRemoveDialogProps) {
  const { t } = useTranslation('companySettings')
  const { dialogRef, handleKeyDown } = useModalDialog({
    isOpen: group !== undefined,
    onClose: onCancel,
  })
  if (group === undefined) return null

  return createPortal(
    <div className={styles.overlay} onKeyDown={handleKeyDown} role="presentation">
      <div
        aria-describedby={BODY_ID}
        aria-labelledby={TITLE_ID}
        aria-modal="true"
        className={styles.dialog}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className={styles.dialogHeader}>
          <h2 id={TITLE_ID}>{t('officeWhatsappGroup.remove.title', { name: group.groupName })}</h2>
          <button
            aria-label={t('officeWhatsappGroup.remove.close')}
            className={styles.iconAction}
            onClick={onCancel}
            type="button"
          >
            <Icon name="close" />
          </button>
        </header>
        <p id={BODY_ID}>{t('officeWhatsappGroup.remove.body')}</p>
        <footer className={styles.dialogFooter}>
          <Button disabled={isRemoving} onClick={onCancel} type="button" variant="ghost">
            {t('officeWhatsappGroup.remove.cancel')}
          </Button>
          <Button disabled={isRemoving} onClick={onConfirm} type="button" variant="secondary">
            <Icon name="trash" />
            {isRemoving
              ? t('officeWhatsappGroup.remove.removing')
              : t('officeWhatsappGroup.remove.confirm')}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
