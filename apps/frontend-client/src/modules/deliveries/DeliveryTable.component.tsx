/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Fragment } from 'react'
import type { CSSProperties } from 'react'

import { PinIcon } from './Icons.component'
import { DeliveryDetail } from './DeliveryDetail.component'
import { DeliveryProgressBar } from './DeliveryProgressBar.component'
import { deliveryProgress, destinationLabel, isLate } from './shared/deliveryList.service'
import { toDeliveryView } from './shared/deliveryStatus.service'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type { Delivery } from '@/modules/shared/portal.types'

export type DeliveryColumn = 'eta' | 'progress' | 'status'

type DeliveryTableProps = Readonly<{
  client: PortalClient
  deliveries: readonly Delivery[]
  hidden: ReadonlySet<DeliveryColumn>
  now: Date
  onToggle: (accessKey: string) => void
  openKey: string | null
}>

function formatEta(value: string | null): string {
  if (value === null) return '—'
  const date = new Date(value)

  return `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}

function StatusBadge({ delivery, now }: Readonly<{ delivery: Delivery; now: Date }>) {
  const view = toDeliveryView(delivery)
  const late = isLate(delivery, now)

  return (
    <span className={`badge badge--${late ? 'alert' : view.badge}`}>
      {late ? 'Atrasada' : view.label}
    </span>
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
}: DeliveryTableProps) {
  const columns =
    3 +
    (hidden.has('status') ? 0 : 1) +
    (hidden.has('progress') ? 0 : 1) +
    (hidden.has('eta') ? 0 : 1)

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Nota</th>
            <th scope="col">Destino</th>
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
                Previsão
              </th>
            )}
            <th scope="col">Ações</th>
          </tr>
        </thead>
        <tbody>
          {deliveries.map((delivery, index) => {
            const percent = deliveryProgress(delivery)
            const isOpen = openKey === delivery.accessKey
            const place = destinationLabel(delivery)

            return (
              <Fragment key={delivery.accessKey}>
                <tr
                  className="data-table__row"
                  style={{ '--i': Math.min(index, 12) } as CSSProperties}
                >
                  <td className="panel__value">
                    {delivery.number}/{delivery.series}
                  </td>
                  <td>
                    <span className="cell-main">{place === '' ? '—' : place}</span>
                    <span className="cell-sub">{delivery.recipientName ?? ''}</span>
                    <span className="cell-mobile">
                      <StatusBadge delivery={delivery} now={now} />
                      <DeliveryProgressBar
                        label={`Andamento da nota ${delivery.number}`}
                        percent={percent}
                      />
                    </span>
                  </td>
                  {!hidden.has('status') && (
                    <td className="col-wide">
                      <StatusBadge delivery={delivery} now={now} />
                    </td>
                  )}
                  {!hidden.has('progress') && (
                    <td className="col-wide">
                      <DeliveryProgressBar
                        label={`Andamento da nota ${delivery.number}`}
                        percent={percent}
                      />
                    </td>
                  )}
                  {!hidden.has('eta') && (
                    <td className="col-wide">{formatEta(delivery.estimatedArrivalAt)}</td>
                  )}
                  <td>
                    <button
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? 'Fechar' : 'Ver'} a nota ${delivery.number}`}
                      className="secondary button-icon"
                      onClick={() => onToggle(delivery.accessKey)}
                      type="button"
                    >
                      <PinIcon />
                      <span className="col-wide-inline">{isOpen ? 'Fechar' : 'Ver'}</span>
                    </button>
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
