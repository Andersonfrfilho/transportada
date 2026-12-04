/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Fragment } from 'react'
import type { CSSProperties } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { ProgressBar } from '@/components/ui/progress'
import { DeliveryDetail } from './DeliveryDetail.component'
import { deliveryProgress, destinationLabel, isLate } from './shared/deliveryList.service'
import { toDeliveryView } from './shared/deliveryStatus.service'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type { Delivery, DeliveryTimes } from '@/modules/shared/portal.types'
import { forecastDelivery } from './shared/deliveryForecast.service'
import { formatMoney, formatShortDateTime } from '@/modules/shared/reportFormat.service'

/** Id da linha da nota: o mapa rola até ela quando o alfinete é aberto. */
export function deliveryRowId(accessKey: string): string {
  return `delivery-row-${accessKey}`
}

export type DeliveryColumn = 'eta' | 'progress' | 'status'

type DeliveryTableProps = Readonly<{
  client: PortalClient
  deliveries: readonly Delivery[]
  hidden: ReadonlySet<DeliveryColumn>
  now: Date
  onToggle: (accessKey: string) => void
  openKey: string | null
  /** Médias do período: base da previsão estimada quando a parada não tem previsão. */
  times: DeliveryTimes | null
}>

/** Entregue mostra quando entregou; em aberto, a previsão (com "≈" quando é estimada pela média). */
function ForecastCell({
  delivery,
  times,
}: Readonly<{ delivery: Delivery; times: DeliveryTimes | null }>) {
  if (delivery.deliveredAt !== null) {
    return (
      <>
        <span className="cell-main">{formatShortDateTime(delivery.deliveredAt)}</span>
        <span className="cell-sub">entregue</span>
      </>
    )
  }
  const forecast = forecastDelivery(delivery, times)
  if (forecast === null) return <>—</>

  return (
    <>
      <span className="cell-main">
        {forecast.isEstimated ? '≈ ' : ''}
        {formatShortDateTime(forecast.at)}
      </span>
      <span className="cell-sub">
        {forecast.isEstimated ? 'pela média do período' : 'previsão da rota'}
      </span>
    </>
  )
}

const BADGE_VARIANT = {
  alert: 'danger',
  done: 'success',
  pending: 'secondary',
  transit: 'warning',
} as const

function StatusBadge({ delivery, now }: Readonly<{ delivery: Delivery; now: Date }>) {
  const view = toDeliveryView(delivery)
  const late = isLate(delivery, now)

  return (
    <Badge variant={BADGE_VARIANT[late ? 'alert' : view.badge]}>
      {late ? 'Atrasada' : view.label}
    </Badge>
  )
}

function Progress({ delivery }: Readonly<{ delivery: Delivery }>) {
  const percent = deliveryProgress(delivery)

  return (
    <ProgressBar
      completed={percent}
      label={`Andamento da nota ${delivery.number}`}
      total={100}
      valueText={`${percent}%`}
    />
  )
}

/** Spec 348 D13.4/D18: tabela no desktop; no celular situação e andamento descem para dentro do destino. */
export function DeliveryTable({
  client,
  deliveries,
  hidden,
  now,
  onToggle,
  openKey,
  times,
}: DeliveryTableProps) {
  const columns =
    5 +
    (hidden.has('status') ? 0 : 1) +
    (hidden.has('progress') ? 0 : 1) +
    (hidden.has('eta') ? 0 : 1)

  return (
    <div className="ui-table-scroll">
      <table className="ui-table ui-table--cards data-table">
        <thead>
          <tr>
            <th scope="col">Nota</th>
            <th scope="col">Destino</th>
            <th className="col-wide" scope="col">
              Cliente
            </th>
            <th className="cell-number" scope="col">
              Valor
            </th>
            {!hidden.has('status') && (
              <th className="col-wide" scope="col">
                Situação
              </th>
            )}
            {!hidden.has('progress') && (
              <th className="col-wide" scope="col">
                Andamento
              </th>
            )}
            {!hidden.has('eta') && (
              <th className="col-wide" scope="col">
                Previsão de conclusão
              </th>
            )}
            <th scope="col">Ações</th>
          </tr>
        </thead>
        <tbody>
          {deliveries.map((delivery, index) => {
            const isOpen = openKey === delivery.accessKey
            const place = destinationLabel(delivery)
            const recipient = delivery.recipientName?.trim() ?? ''

            return (
              <Fragment key={delivery.accessKey}>
                <tr
                  className="data-table__row"
                  id={deliveryRowId(delivery.accessKey)}
                  style={{ '--i': Math.min(index, 12) } as CSSProperties}
                >
                  <td className="panel__value" data-label="Nota">
                    {delivery.number}/{delivery.series}
                  </td>
                  <td data-label="Destino">
                    <span className="cell-main">{place === '' ? '—' : place}</span>
                    <span className="cell-mobile">
                      {recipient !== '' && <span className="cell-client">{recipient}</span>}
                      <StatusBadge delivery={delivery} now={now} />
                      <Progress delivery={delivery} />
                    </span>
                  </td>
                  <td className="col-wide" data-label="Cliente">
                    <span className="cell-client" title={recipient}>
                      {recipient === '' ? '—' : recipient}
                    </span>
                  </td>
                  <td className="cell-number" data-label="Valor">
                    {formatMoney(delivery.totalValue)}
                  </td>
                  {!hidden.has('status') && (
                    <td className="col-wide" data-label="Situação">
                      <StatusBadge delivery={delivery} now={now} />
                    </td>
                  )}
                  {!hidden.has('progress') && (
                    <td className="col-wide" data-label="Andamento">
                      <Progress delivery={delivery} />
                    </td>
                  )}
                  {!hidden.has('eta') && (
                    <td className="col-wide" data-label="Previsão de conclusão">
                      <ForecastCell delivery={delivery} times={times} />
                    </td>
                  )}
                  <td className="data-table__actions">
                    <Button
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? 'Fechar' : 'Ver'} a nota ${delivery.number}`}
                      onClick={() => onToggle(delivery.accessKey)}
                      type="button"
                      variant="secondary"
                    >
                      <Icon name={isOpen ? 'close' : 'map-pin'} size="sm" />
                      <span className="col-wide-inline">{isOpen ? 'Fechar' : 'Ver'}</span>
                    </Button>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="data-table__detail">
                    <td colSpan={columns}>
                      <DeliveryDetail client={client} delivery={delivery} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
