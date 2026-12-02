/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T4 (RF2, D2): o "precisa do XML" e os e-mails de cada parada da viagem, lidos e gravados pelo painel.
 * Nulo em `required` segue o cadastro do cliente; os e-mails da parada, quando existem, substituem os do cadastro (D5).
 * O endereço em claro só entra no corpo do PUT; toda resposta leva a forma mascarada.
 */
import { ApiError } from '../../shared/api.error.js'

export type TripStopNfeXmlRecipient = {
  readonly addressMasked: string
  /** Contato do cadastro (`delivery_client_contacts.id`) ou `null` para o e-mail digitado na rota. */
  readonly contactId: string | null
  readonly id: string
}

export type TripStopNfeXml = {
  /** E-mails `nfe_xml` do cadastro do cliente da parada. */
  readonly clientRecipients: readonly TripStopNfeXmlRecipient[]
  readonly clientName: string | null
  readonly clientNeedsNfeXml: boolean
  /** O que vale para esta parada: o override, senão o cadastro. */
  readonly effectiveRequired: boolean
  /** Override da rota; `null` segue o cadastro. */
  readonly required: boolean | null
  readonly stopId: string
  /** E-mails do override da parada. Vazio: valem os do cadastro. */
  readonly stopRecipients: readonly TripStopNfeXmlRecipient[]
}

export type TripStopNfeXmlWrite = {
  readonly addresses: readonly string[]
  /** Contatos do cadastro a somar ao override (os que já estão nele ficam como estão). */
  readonly contactIds: readonly string[]
  /** Linhas do override atual (`stopRecipients[].id`) a manter; as que faltam aqui saem. O endereço nunca volta claro. */
  readonly keepRecipientIds: readonly string[]
  readonly required: boolean | null
  /** D2: grava a escolha e os e-mails novos também no cadastro do cliente. */
  readonly saveToClient: boolean
}

export type TripStopNfeXmlActor = {
  readonly companyId: string
  readonly correlationId: string
  readonly userId: string
}

export type TripStopNfeXmlPort = {
  listByTrip(input: {
    readonly companyId: string
    readonly tripId: string
  }): Promise<readonly TripStopNfeXml[] | null>
  /** `null` quando a parada não é desta viagem nesta empresa. */
  save(input: {
    readonly actor: TripStopNfeXmlActor
    readonly stopId: string
    readonly tripId: string
    readonly values: TripStopNfeXmlWrite
  }): Promise<TripStopNfeXml | null>
}

export class TripStopNfeXmlNotFoundError extends ApiError {
  public constructor() {
    super({ code: 'TRIP_STOP_NOT_FOUND', message: 'Trip stop was not found', status: 404 })
  }
}

export class TripStopNfeXmlClosedError extends ApiError {
  public constructor() {
    super({
      code: 'TRIP_STOP_NFE_XML_TRIP_CLOSED',
      message: 'The trip already left; the stop XML setting can no longer be changed',
      status: 409,
    })
  }
}

export class TripStopNfeXmlContactInvalidError extends ApiError {
  public constructor() {
    super({
      code: 'TRIP_STOP_NFE_XML_CONTACT_INVALID',
      message: 'The contact is not an e-mail of this stop client',
      status: 422,
    })
  }
}

export class TripStopNfeXmlClientMissingError extends ApiError {
  public constructor() {
    super({
      code: 'TRIP_STOP_NFE_XML_CLIENT_MISSING',
      message: 'The stop has no registered delivery client to save the setting to',
      status: 409,
    })
  }
}

export type TripStopNfeXmlUseCase = {
  list(input: {
    readonly companyId: string
    readonly tripId: string
  }): Promise<readonly TripStopNfeXml[]>
  save(input: {
    readonly actor: TripStopNfeXmlActor
    readonly stopId: string
    readonly tripId: string
    readonly values: TripStopNfeXmlWrite
  }): Promise<TripStopNfeXml>
}

export function createTripStopNfeXmlUseCase(dependencies: {
  readonly repository: TripStopNfeXmlPort
}): TripStopNfeXmlUseCase {
  return {
    async list(input) {
      const found = await dependencies.repository.listByTrip(input)
      if (found === null) throw new TripStopNfeXmlNotFoundError()
      return found
    },
    async save(input) {
      const saved = await dependencies.repository.save(input)
      if (saved === null) throw new TripStopNfeXmlNotFoundError()
      return saved
    },
  }
}
