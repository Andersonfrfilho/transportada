/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2 (D1, D2, D5): quem recebe o XML de uma nota. A ordem de D5 é por **grupo**: os e-mails da parada (override
 * da rota) → os `nfe_xml` do cadastro do cliente → o `<dest><email>` da nota. O primeiro grupo com e-mail é o
 * pré-marcado (o que vai sem escolha, inclusive na automação); os outros aparecem como opção. Endereço repetido entre
 * grupos aparece uma vez só, no primeiro.
 */
import { maskEmailAddress } from '../../shared/email-address-mask.policy.js'
import type { NfeXmlDeliveryAddressSource } from '../../shared/nfe-xml-delivery.constant.js'
import { normalizeNfeXmlAddressKey } from '../domain/nfe-xml-delivery.policy.js'
import type {
  NfeXmlDeliveryTransactionPort,
  NfeXmlDocumentFacts,
} from './nfe-xml-delivery-transaction.port.js'
import type { NfeXmlDeliveryRecipientOption } from './nfe-xml-delivery.port.js'

type Candidate = Readonly<{
  address: string
  contactId: null | string
  label: null | string
  nfeRecipient: boolean
  source: Exclude<NfeXmlDeliveryAddressSource, 'informed'>
  stopRecipientId: null | string
}>

export type NfeXmlRecipientResolution = Readonly<{
  /** D13: o cliente já tem e-mail `nfe_xml` no cadastro (o app avisa antes de mandar a um digitado). */
  clientHasRegistered: boolean
  options: readonly NfeXmlDeliveryRecipientOption[]
  /** Os endereços do primeiro grupo com e-mail (D5), para o envio sem escolha. */
  preselected: readonly Readonly<{
    address: string
    contactId: null | string
    source: Exclude<NfeXmlDeliveryAddressSource, 'informed'>
  }>[]
  required: boolean
}>

export async function resolveDefaultNfeXmlRecipients(params: {
  readonly companyId: string
  readonly document: NfeXmlDocumentFacts
  readonly transaction: NfeXmlDeliveryTransactionPort
}): Promise<NfeXmlRecipientResolution> {
  const { companyId, document, transaction } = params
  const stop =
    document.stopId === null
      ? null
      : await transaction.findStop({ companyId, stopId: document.stopId })
  const client =
    document.recipientTaxId === null
      ? null
      : await transaction.findClient({ companyId, taxId: document.recipientTaxId })
  const clientEmails =
    client === null
      ? []
      : await transaction.listClientNfeXmlEmails({ companyId, taxId: client.taxId })

  const groups: readonly (readonly Candidate[])[] = [
    (stop?.recipients ?? []).map((recipient) => ({
      address: recipient.address,
      contactId: recipient.contactId,
      label: recipient.label,
      nfeRecipient: false,
      source: 'stop' as const,
      stopRecipientId: recipient.id,
    })),
    clientEmails.map((email) => ({
      address: email.address,
      contactId: email.id,
      label: email.label === '' ? null : email.label,
      nfeRecipient: false,
      source: 'client' as const,
      stopRecipientId: null,
    })),
    document.recipientEmail === null
      ? []
      : [
          {
            address: document.recipientEmail,
            contactId: null,
            label: null,
            nfeRecipient: true,
            source: 'nfe' as const,
            stopRecipientId: null,
          },
        ],
  ]
  const preselectedGroup = groups.findIndex((group) => group.length > 0)
  const seen = new Set<string>()
  const options: NfeXmlDeliveryRecipientOption[] = []
  const preselected: NfeXmlRecipientResolution['preselected'][number][] = []
  groups.forEach((group, index) => {
    for (const candidate of group) {
      const key = normalizeNfeXmlAddressKey(candidate.address)
      if (seen.has(key)) continue
      seen.add(key)
      const isPreselected = index === preselectedGroup
      options.push({
        addressMasked: maskEmailAddress(candidate.address),
        contactId: candidate.contactId,
        label: candidate.label,
        nfeRecipient: candidate.nfeRecipient,
        preselected: isPreselected,
        source: candidate.source,
        stopRecipientId: candidate.stopRecipientId,
      })
      if (isPreselected) {
        preselected.push({
          address: candidate.address,
          contactId: candidate.contactId,
          source: candidate.source,
        })
      }
    }
  })

  return {
    clientHasRegistered: clientEmails.length > 0,
    options,
    preselected,
    required: stop?.nfeXmlRequired ?? client?.needsNfeXml ?? false,
  }
}
