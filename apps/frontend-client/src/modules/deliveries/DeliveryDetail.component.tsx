/* Copyright (c) 2026 Ada Technology. MIT License. */
import { DeliveryMap } from '@/components/DeliveryMap.component'
import { DeliveryTimeline } from './DeliveryTimeline.component'
import { useDeliveryEvents, useDeliveryLocation } from './queries/portal.query'
import { isSchedulable, isTrackable } from './shared/deliveryStatus.service'
import { ScheduleForm } from './ScheduleForm.component'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type { Delivery } from '@/modules/shared/portal.types'

type DeliveryDetailProps = Readonly<{ client: PortalClient; delivery: Delivery }>

/** O que o cartão antigo mostrava ao abrir: motivo da devolução, linha do tempo, mapa e agendamento. */
export function DeliveryDetail({ client, delivery }: DeliveryDetailProps) {
  const trackable = isTrackable(delivery)
  const location = useDeliveryLocation(client, {
    accessKey: delivery.accessKey,
    enabled: trackable,
  })
  const events = useDeliveryEvents(client, { accessKey: delivery.accessKey, enabled: true })

  return (
    <div className="delivery-detail">
      {delivery.returnReason !== null && delivery.returnReason !== '' && (
        <p>
          <span className="panel__label">Motivo da devolução</span>{' '}
          <span className="panel__value">{delivery.returnReason}</span>
        </p>
      )}
      {events.data !== undefined && <DeliveryTimeline events={events.data} />}
      {trackable && location.data != null && (
        <DeliveryMap destination={events.data?.destination ?? null} location={location.data} />
      )}
      {/* Sem posição não se explica por quê: o motorista pode não ter consentido, e dizer isso
          seria contar ao cliente algo que é do motorista. */}
      {trackable && location.data == null && !location.isLoading && (
        <p className="panel__label">Sem posição no momento.</p>
      )}
      {isSchedulable(delivery) && <ScheduleForm accessKey={delivery.accessKey} client={client} />}
    </div>
  )
}
