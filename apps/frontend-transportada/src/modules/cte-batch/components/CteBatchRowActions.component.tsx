/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

import type { CteBatchInvoiceDownloadController } from '../hooks/useCteBatchInvoiceDownload.hook'
import type { CteBatchSummary } from '../shared/cteBatchClient.service'
import { canCancelBatch } from '../shared/cteBatchItemActions.service'
import styles from '../styles/cteBatch.module.css'
import { CteBatchInvoiceAction } from './CteBatchInvoiceAction.component'

type CteBatchRowActionsProps = Readonly<{
  batch: CteBatchSummary
  invoiceDownload: CteBatchInvoiceDownloadController
  isOpen: boolean
  onBill: (batches: readonly CteBatchSummary[]) => void
  onCancel: (batch: CteBatchSummary) => void
  onOpenItems: (batch: CteBatchSummary) => void
  permissions: readonly string[]
}>

export function CteBatchRowActions({
  batch,
  invoiceDownload,
  isOpen,
  onBill,
  onCancel,
  onOpenItems,
  permissions,
}: CteBatchRowActionsProps) {
  const { t } = useTranslation('cteBatch')

  return (
    <div className={styles.rowActions}>
      <Button onClick={() => onOpenItems(batch)} size="sm" type="button" variant="ghost">
        <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} />
        {isOpen ? t('actions.closeItems') : t('actions.openItems')}
      </Button>
      <CteBatchInvoiceAction
        batch={batch}
        invoiceDownload={invoiceDownload}
        onBill={onBill}
        permissions={permissions}
      />
      {canCancelBatch({ batch, permissions }) ? (
        <Button onClick={() => onCancel(batch)} size="sm" type="button" variant="secondary">
          <Icon name="alert" />
          {t('actions.cancel')}
        </Button>
      ) : null}
    </div>
  )
}
