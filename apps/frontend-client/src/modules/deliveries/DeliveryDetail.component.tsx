/* Copyright (c) 2026 Ada Technology. MIT License. */
import { returnReasonLabel } from '@/modules/shared/returnReason.service'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DeliveryMap } from '@/components/DeliveryMap.component'
import { DeliveryProofs } from './DeliveryProofs.component'
import { DeliveryTimeline } from './DeliveryTimeline.component'
import { useDeliveryEvents, useDeliveryLocation, useSupport } from './queries/portal.query'
import { buildSupportWhatsappLink } from './shared/supportWhatsapp.service'
import { isSchedulable, isTrackable, showsAddressChange } from './shared/deliveryStatus.service'
import { AddressChangeSection } from './AddressChangeSection.component'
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
  const support = useSupport(client)
  const whatsappLink = buildSupportWhatsappLink({
    number: delivery.number,
    series: delivery.series,
    whatsapp: support.data?.whatsapp ?? null,
  })

  return (
    <div className="delivery-detail">
      {delivery.returnReason !== null && delivery.returnReason !== '' && (
        <p>
          <span className="panel__label">Motivo da devolução</span>{' '}
          <span className="panel__value">{returnReasonLabel(delivery.returnReason)}</span>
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
      <DeliveryProofs accessKey={delivery.accessKey} client={client} />
      {whatsappLink !== null && (
        <Button asChild variant="secondary">
          <a href={whatsappLink} rel="noopener noreferrer" target="_blank">
            <Icon name="message" size="sm" />
            Falar pelo WhatsApp
          </a>
        </Button>
      )}
      {isSchedulable(delivery) && <ScheduleForm accessKey={delivery.accessKey} client={client} />}
      {showsAddressChange(delivery) && (
        <AddressChangeSection accessKey={delivery.accessKey} client={client} />
      )}
    </div>
  )
}
