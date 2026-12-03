/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import { useDeliveries } from '@/modules/deliveries/queries/portal.query'
import type { DeliveryPeriodQuery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { deliveriesToCsv, filterByPeriod } from './deliveryReport.service'

type CsvExportButtonProps = Readonly<{ client: PortalClient; period: DeliveryPeriodQuery | null }>

/** Planilha das notas do período (abre no Excel), sem chave de acesso. */
export function CsvExportButton({ client, period }: CsvExportButtonProps) {
  const deliveries = useDeliveries(client)
  const inPeriod = filterByPeriod(deliveries.data ?? [], {
    from: period?.from ?? '',
    to: period?.to ?? '',
  })

  function download() {
    const blob = new Blob(['﻿', deliveriesToCsv(inPeriod)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'entregas.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Button disabled={inPeriod.length === 0} onClick={download} type="button" variant="secondary">
      Exportar planilha
    </Button>
  )
}
