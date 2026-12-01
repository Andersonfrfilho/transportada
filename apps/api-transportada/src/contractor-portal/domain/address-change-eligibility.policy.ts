/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { TripDocumentSeparationStatus, TripStatus } from '../../database/trip.schema.js'
import { isTripDispatched } from '../../trips/domain/trip-state.policy.js'

/**
 * Spec 348 D23: por que a nota não aceita mais pedido de alteração de endereço. Lista fechada — a tela
 * traduz cada motivo numa frase e nunca recebe texto do servidor.
 *
 * - `loaded`: a carga já foi embarcada (o roteiro está montado);
 * - `in_transit`: a viagem saiu (`dispatched`, `in_transit`, `on_delivery_route`);
 * - `delivered` / `returned`: a nota fechou;
 * - `trip_closed`: a viagem da nota foi concluída ou cancelada sem soltar a nota.
 */
export const ADDRESS_CHANGE_BLOCK_REASONS = [
  'delivered',
  'in_transit',
  'loaded',
  'returned',
  'trip_closed',
] as const
export type AddressChangeBlockReason = (typeof ADDRESS_CHANGE_BLOCK_REASONS)[number]

export type AddressChangeEligibility =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: AddressChangeBlockReason }

export type AddressChangeEligibilityInput = {
  readonly deliveredAt: Date | string | null
  /** `null` = a nota não está em viagem nenhuma ("Recebida"). */
  readonly separationStatus: TripDocumentSeparationStatus | null
  readonly tripStatus: TripStatus | null
}

/**
 * Spec 348 D23: a alteração de endereço vale enquanto a nota está **Recebida** (fora de viagem) ou **Em
 * separação** (`pending`/`separated`, viagem antes do despacho). Mesma janela do agendamento
 * (`isSchedulable` no portal), mas medida aqui, com o eixo da nota: o portal junta "embarcada" em "Em
 * separação" para o cliente, e a regra precisa da diferença — depois de embarcada, o roteiro já foi
 * montado e mudar o endereço seria cobrar do motorista na rua.
 *
 * A ordem dos testes é a do pior caso: a nota fechada vence a viagem, que vence a carga.
 */
export function resolveAddressChangeEligibility(
  input: AddressChangeEligibilityInput,
): AddressChangeEligibility {
  if (input.separationStatus === 'returned') return blocked('returned')
  if (input.deliveredAt !== null || input.separationStatus === 'delivered') {
    return blocked('delivered')
  }
  if (input.tripStatus !== null) {
    if (isTripDispatched(input.tripStatus)) return blocked('in_transit')
    if (input.tripStatus === 'completed' || input.tripStatus === 'cancelled') {
      return blocked('trip_closed')
    }
  }
  if (input.separationStatus === 'loaded') return blocked('loaded')

  return { allowed: true }
}

function blocked(reason: AddressChangeBlockReason): AddressChangeEligibility {
  return { allowed: false, reason }
}
