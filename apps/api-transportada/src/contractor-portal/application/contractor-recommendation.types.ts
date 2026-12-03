/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B1: o que a lista dos clientes atendidos devolve. São clientes **do próprio recorte** do contratante:
 * o nome sai (como na lista de notas), o documento nunca; a coordenada é a da última parada entregue dele.
 */
import type {
  ContractorServedRecipientSortKey,
  ContractorSortDirection,
} from '../domain/contractor-recommendation.policy.js'

export type ContractorServedRecipientRow = {
  /** `Cidade/UF` do endereço do cliente; `null` quando o cadastro não tem. */
  readonly city: string | null
  readonly daysSinceLastOrder: number
  /** Entregas dentro do período pedido. */
  readonly delivered: number
  /** Valor entregue dentro do período (texto decimal, duas casas). */
  readonly deliveredValue: string
  readonly isInactive: boolean
  readonly label: string | null
  /** Última entrega em todo o histórico; `null` se nada foi entregue ainda. */
  readonly lastDeliveredAt: string | null
  /** Última nota emitida em todo o histórico. */
  readonly lastOrderAt: string
  readonly pin: { readonly latitude: number; readonly longitude: number } | null
}

export type ContractorServedRecipients = {
  readonly inactiveDays: number
  readonly page: number
  readonly perPage: number
  readonly rows: readonly ContractorServedRecipientRow[]
  readonly total: number
}

export type ListContractorServedRecipientsFilter = {
  readonly direction: ContractorSortDirection
  readonly onlyInactive: boolean
  readonly page: number
  readonly perPage: number
  readonly search: string | undefined
  readonly sort: ContractorServedRecipientSortKey
}
