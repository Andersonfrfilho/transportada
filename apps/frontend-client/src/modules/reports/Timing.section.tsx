/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { useOccurrenceStages, useRecipientDwell } from '@/modules/deliveries/queries/portal.query'
import type { DeliveryPeriodQuery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { BreakdownTable } from './BreakdownTable.component'
import { buildOccurrenceStageTable, buildRecipientDwellTable } from './timingTables.service'

type TimingSectionProps = Readonly<{ client: PortalClient; period: DeliveryPeriodQuery }>

function TimingError({ title }: Readonly<{ title: string }>) {
  return (
    <section aria-label={title} className="panel">
      <h2 className="panel__title">{title}</h2>
      <p className="map-panel__empty">Não foi possível carregar este relatório agora.</p>
    </section>
  )
}

/** Spec 354 T6.7/T6.8: tempo por etapa da ocorrência e tempo no cliente, cada um com a própria planilha. */
export function TimingSection({ client, period }: TimingSectionProps) {
  const stages = useOccurrenceStages(client, period)
  const dwell = useRecipientDwell(client, period)
  const stagesTable = useMemo(
    () => (stages.data === undefined ? null : buildOccurrenceStageTable(stages.data)),
    [stages.data],
  )
  const dwellTable = useMemo(
    () => (dwell.data === undefined ? null : buildRecipientDwellTable(dwell.data)),
    [dwell.data],
  )

  return (
    <>
      {stages.error === null ? (
        stagesTable !== null && <BreakdownTable table={stagesTable} />
      ) : (
        <TimingError title="Tempo por etapa da ocorrência" />
      )}
      {dwell.error === null ? (
        dwellTable !== null && <BreakdownTable table={dwellTable} />
      ) : (
        <TimingError title="Tempo no cliente" />
      )}
    </>
  )
}
