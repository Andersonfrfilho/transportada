/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMemo } from 'react'

import { useDeliveryBreakdowns } from '@/modules/deliveries/queries/portal.query'
import type { DeliveryPeriodQuery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { BreakdownTable } from './BreakdownTable.component'
import { buildBreakdownTables, isReturnsTable } from './breakdownTables.service'

/** Devoluções ainda não vão ao cliente (dono, 04/12/2026): `VITE_PORTAL_SHOW_RETURNS=true` liga os dois blocos. */
const SHOW_RETURNS = import.meta.env.VITE_PORTAL_SHOW_RETURNS === 'true'

type BreakdownsSectionProps = Readonly<{ client: PortalClient; period: DeliveryPeriodQuery }>

/** Spec 354: pontualidade, devoluções, valor, maiores clientes, parados e tempo, cada um com a própria planilha. */
export function BreakdownsSection({ client, period }: BreakdownsSectionProps) {
  const breakdowns = useDeliveryBreakdowns(client, period)
  const tables = useMemo(
    () =>
      breakdowns.data === undefined
        ? []
        : buildBreakdownTables(breakdowns.data).filter(
            (table) => SHOW_RETURNS || !isReturnsTable(table),
          ),
    [breakdowns.data],
  )

  if (breakdowns.error !== null) {
    return (
      <section aria-label="Relatório detalhado" className="panel">
        <p className="map-panel__empty">Não foi possível carregar o relatório detalhado agora.</p>
      </section>
    )
  }
  if (breakdowns.isLoading) {
    return <p aria-busy="true">Carregando o relatório detalhado…</p>
  }

  return (
    <>
      {tables.map((table) => (
        <BreakdownTable key={table.fileName} table={table} />
      ))}
    </>
  )
}
