/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import type { DeliveryPeriodQuery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type { ServedRecipient, ServedRecipientsQuery } from '@/modules/shared/recommendation.types'
import {
  RECIPIENTS_EXPORT_MAX_PAGES,
  RECIPIENTS_EXPORT_PAGE_SIZE,
  recipientsToCsv,
} from './recommendation.service'

type RecipientsExportButtonsProps = Readonly<{
  client: PortalClient
  page: readonly ServedRecipient[]
  period: DeliveryPeriodQuery | null
  query: ServedRecipientsQuery
  total: number
}>

function download(rows: readonly ServedRecipient[], fileName: string) {
  const blob = new Blob(['﻿', recipientsToCsv(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

/** Planilha só desta página ou de todos os clientes do filtro (páginas de 100 pedidas juntas). */
export function RecipientsExportButtons({
  client,
  page,
  period,
  query,
  total,
}: RecipientsExportButtonsProps) {
  const [isExporting, setIsExporting] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  async function handleExportAll() {
    if (period === null) return
    setIsExporting(true)
    setHasFailed(false)
    try {
      const pageCount = Math.min(
        RECIPIENTS_EXPORT_MAX_PAGES,
        Math.ceil(total / RECIPIENTS_EXPORT_PAGE_SIZE),
      )
      const pages = await Promise.all(
        Array.from({ length: pageCount }, (_, index) =>
          client.listServedRecipients({
            period,
            query: { ...query, page: index + 1, perPage: RECIPIENTS_EXPORT_PAGE_SIZE },
          }),
        ),
      )
      download(
        pages.flatMap((result) => result.rows),
        'clientes-atendidos.csv',
      )
    } catch {
      setHasFailed(true)
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <>
      <Button
        disabled={page.length === 0}
        onClick={() => download(page, 'clientes-atendidos-pagina.csv')}
        type="button"
        variant="secondary"
      >
        Exportar esta página
      </Button>
      <Button
        disabled={total === 0 || isExporting || period === null}
        onClick={() => void handleExportAll()}
        type="button"
        variant="secondary"
      >
        {isExporting ? 'Gerando…' : 'Exportar todos do filtro'}
      </Button>
      {hasFailed && <span role="alert">Não foi possível gerar a planilha agora.</span>}
    </>
  )
}
