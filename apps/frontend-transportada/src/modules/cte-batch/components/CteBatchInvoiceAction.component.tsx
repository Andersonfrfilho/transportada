/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

import type { CteBatchInvoiceDownloadController } from '../hooks/useCteBatchInvoiceDownload.hook'
import { canBillBatch, canDownloadBatchInvoice } from '../shared/cteBatchBilling.service'
import type { CteBatchSummary } from '../shared/cteBatchClient.service'

type CteBatchInvoiceActionProps = Readonly<{
  batch: CteBatchSummary
  invoiceDownload: CteBatchInvoiceDownloadController
  onBill: (batches: readonly CteBatchSummary[]) => void
  permissions: readonly string[]
}>

/**
 * Lote já faturado troca "Gerar fatura" por "Baixar fatura" (uma fatura) ou por um botão por
 * fatura (lote com tomadores diferentes) — o mesmo PDF da tela de Faturas. Se sobrar CT-e autorizado
 * sem fatura, "Gerar fatura" continua ao lado.
 */
export function CteBatchInvoiceAction({
  batch,
  invoiceDownload,
  onBill,
  permissions,
}: CteBatchInvoiceActionProps) {
  const { t } = useTranslation('cteBatch')

  const hasInvoices = batch.invoices.length > 0
  const isSingle = batch.invoices.length === 1
  const canDownload = hasInvoices && canDownloadBatchInvoice({ permissions })
  const canBillRest =
    canBillBatch({ batch, permissions }) && (!hasInvoices || batch.hasUnbilledCtes)

  return (
    <>
      {canDownload
        ? batch.invoices.map((invoice) => {
            const isPending = invoiceDownload.pendingInvoiceId === invoice.id
            return (
              <Button
                disabled={invoiceDownload.pendingInvoiceId !== null}
                key={invoice.id}
                onClick={() => invoiceDownload.download(invoice.id)}
                size="sm"
                type="button"
                variant="secondary"
              >
                <Icon name={isPending ? 'spinner' : 'download'} />
                {isPending
                  ? t('actions.downloadInvoiceLoading')
                  : isSingle
                    ? t('actions.downloadInvoice')
                    : t('actions.downloadInvoiceNumber', { number: invoice.number })}
              </Button>
            )
          })
        : null}
      {canBillRest ? (
        <Button onClick={() => onBill([batch])} size="sm" type="button" variant="secondary">
          <Icon name="invoice" />
          {t('actions.bill')}
        </Button>
      ) : null}
    </>
  )
}
