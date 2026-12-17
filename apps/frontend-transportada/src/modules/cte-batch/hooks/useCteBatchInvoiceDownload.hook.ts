/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { getBillingClient } from '@/modules/billing/hooks/useBillingWorkspace.hook'
import {
  createBillingDocumentWindowDownload,
  resolveBillingDocumentMessageKey,
} from '@/modules/billing/shared/billingDocumentDownload.service'

const documentDownload = createBillingDocumentWindowDownload()

export type CteBatchInvoiceDownloadController = ReturnType<typeof useCteBatchInvoiceDownload>

/** Mesmo caminho da tela de faturas: gera/recupera o PDF e abre o link numa aba nova. */
export function useCteBatchInvoiceDownload() {
  const [pendingInvoiceId, setPendingInvoiceId] = useState<null | string>(null)
  const [errorKey, setErrorKey] = useState<null | string>(null)
  const mutation = useMutation({
    mutationFn: (invoiceId: string) => getBillingClient().generateDocument({ invoiceId }),
    onError: (error) => setErrorKey(resolveBillingDocumentMessageKey(error)),
    onSettled: () => setPendingInvoiceId(null),
    onSuccess: (document) => documentDownload.openDocument(document),
  })

  function download(invoiceId: string): void {
    if (pendingInvoiceId !== null) return
    setErrorKey(null)
    setPendingInvoiceId(invoiceId)
    mutation.mutate(invoiceId)
  }

  return { download, errorKey, pendingInvoiceId }
}
