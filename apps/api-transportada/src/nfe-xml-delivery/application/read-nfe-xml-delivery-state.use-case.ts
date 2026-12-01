/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2 (RF3, RF7): o estado do envio do XML de uma nota — se a parada pede o XML, quem pode receber (mascarado,
 * com a referência que o envio aceita de volta), o que já saiu e quantos pedidos ainda cabem hoje. Mesma regra de
 * alcance do envio: o motorista só lê nota viva da viagem atual dele; o escritório, a da viagem do caminho.
 */
import { startOfBrasiliaDay } from '../../occurrence-conversation/application/forward-contractor-reply-by-whatsapp.use-case.js'
import { maskEmailAddress } from '../../shared/email-address-mask.policy.js'
import { NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY } from '../../shared/nfe-xml-delivery.constant.js'
import type { NfeXmlDeliveryDependencies } from './send-nfe-xml-to-client.use-case.js'
import { reachNfeXmlDocument } from './send-nfe-xml-to-client.use-case.js'
import { resolveDefaultNfeXmlRecipients } from './nfe-xml-recipients.service.js'
import type { ReadNfeXmlDeliveryState } from './nfe-xml-delivery.port.js'

/** O histórico mostra os envios mais recentes primeiro, no máximo estes. */
const HISTORY_LIMIT = 20

export function createReadNfeXmlDeliveryStateUseCase(
  dependencies: Pick<NfeXmlDeliveryDependencies, 'clock' | 'findCurrentTripId' | 'unitOfWork'>,
): ReadNfeXmlDeliveryState {
  return (input) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const { companyId, driverId } = input
      const document = await reachNfeXmlDocument({
        companyId,
        currentTripId: () =>
          driverId === null
            ? Promise.resolve(null)
            : dependencies.findCurrentTripId({ companyId, driverId }),
        lock: false,
        target: input.target,
        transaction,
      })
      const resolution = await resolveDefaultNfeXmlRecipients({ companyId, document, transaction })
      const deliveries = await transaction.listDeliveries({
        companyId,
        nfeDocumentId: document.nfeDocumentId,
      })
      const requestsToday = await transaction.countRequestsSince({
        companyId,
        nfeDocumentId: document.nfeDocumentId,
        since: startOfBrasiliaDay(dependencies.clock()),
      })
      return {
        clientHasRegistered: resolution.clientHasRegistered,
        dailyRemaining: Math.max(
          0,
          NFE_XML_DELIVERY_MAX_REQUESTS_PER_DOCUMENT_PER_DAY - requestsToday,
        ),
        deliveries: deliveries.slice(0, HISTORY_LIMIT).map((delivery) => ({
          addressMasked: delivery.address === null ? null : maskEmailAddress(delivery.address),
          channel: delivery.channel,
          deliveryId: delivery.id,
          reason: delivery.reason,
          requestedAt: delivery.createdAt.toISOString(),
          sentAt: delivery.sentAt?.toISOString() ?? null,
          status: delivery.status,
        })),
        documentId: document.tripDocumentId,
        recipients: resolution.options,
        required: resolution.required,
      }
    })
}
