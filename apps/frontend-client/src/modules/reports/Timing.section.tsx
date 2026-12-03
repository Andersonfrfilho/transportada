/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { useOccurrenceStages } from '@/modules/deliveries/queries/portal.query'
import type { DeliveryPeriodQuery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { BreakdownTable } from './BreakdownTable.component'
import { buildOccurrenceStageTable } from './timingTables.service'

type TimingSectionProps = Readonly<{ client: PortalClient; period: DeliveryPeriodQuery }>

/** Spec 354 T6.7: tempo por etapa da ocorrência, com a própria planilha. */
export function TimingSection({ client, period }: TimingSectionProps) {
  const stages = useOccurrenceStages(client, period)
  const stagesTable = useMemo(
    () => (stages.data === undefined ? null : buildOccurrenceStageTable(stages.data)),
    [stages.data],
  )

  if (stages.error !== null) {
    return (
      <section aria-label="Tempo por etapa da ocorrência" className="panel">
        <h2 className="panel__title">Tempo por etapa da ocorrência</h2>
        <p className="map-panel__empty">Não foi possível carregar este relatório agora.</p>
      </section>
    )
  }

  return stagesTable === null ? null : <BreakdownTable table={stagesTable} />
}
