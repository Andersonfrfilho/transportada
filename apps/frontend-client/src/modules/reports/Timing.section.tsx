/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { useRecipientDwell } from '@/modules/deliveries/queries/portal.query'
import type { DeliveryPeriodQuery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { BreakdownTable } from './BreakdownTable.component'
import { buildRecipientDwellTable } from './timingTables.service'

type TimingSectionProps = Readonly<{ client: PortalClient; period: DeliveryPeriodQuery }>

function TimingError({ title }: Readonly<{ title: string }>) {
  return (
    <section aria-label={title} className="panel">
      <h2 className="panel__title">{title}</h2>
      <p className="map-panel__empty">Não foi possível carregar este relatório agora.</p>
    </section>
  )
}

/** Spec 354 T6.8: tempo no cliente, com a própria planilha (o tempo por etapa vive em "Ocorrências por tipo"). */
export function TimingSection({ client, period }: TimingSectionProps) {
  const dwell = useRecipientDwell(client, period)
  const dwellTable = useMemo(
    () => (dwell.data === undefined ? null : buildRecipientDwellTable(dwell.data)),
    [dwell.data],
  )

  return (
    <>
      {dwell.error === null ? (
        dwellTable !== null && <BreakdownTable table={dwellTable} />
      ) : (
        <TimingError title="Tempo no cliente" />
      )}
    </>
  )
}
