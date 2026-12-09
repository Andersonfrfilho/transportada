/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { Delivery, DeliveryVehicleCategory } from '@/modules/shared/portal.types'
import { isLate } from './deliveryList.service'
import { toDeliveryView } from './deliveryStatus.service'
import {
  ALERT_GLYPH,
  BOX_GLYPH,
  DONE_GLYPH,
  FORKLIFT_GLYPH,
  RETURN_GLYPH,
  VEHICLE_GLYPH,
  WAREHOUSE_GLYPH,
} from './mapIcons.constant'

/**
 * Um status por situação real da nota (spec 354 RF-B3): `received` (barracão: ainda não separada),
 * `separated` (caixa), `loading` (empilhadeira: carregada, a viagem ainda não saiu) e `transit`
 * (veículo: despachada, a caminho ou em entrega). Nenhum status sem dado por trás.
 */
export type MapStatus =
  | 'delivered'
  | 'late'
  | 'loading'
  | 'received'
  | 'returned'
  | 'separated'
  | 'transit'

/** Ordem da legenda: o caminho da nota, depois o desvio (atrasada) e os finais. */
export const MAP_STATUS_ORDER: readonly MapStatus[] = [
  'received',
  'separated',
  'loading',
  'transit',
  'late',
  'delivered',
  'returned',
]

export const MAP_STATUS_LABEL: Readonly<Record<MapStatus, string>> = {
  delivered: 'Entregue',
  late: 'Atrasada',
  loading: 'Carregando',
  received: 'Aguardando separação',
  returned: 'Devolvida',
  separated: 'Separada',
  transit: 'Despachada / a caminho',
}

/** Nota da legenda: o veículo do pino de "a caminho" segue o tipo do veículo da viagem. */
export const MAP_VEHICLE_LEGEND_NOTE =
  'O ícone de despachada / a caminho segue o tipo do veículo da viagem.'

/**
 * Legenda dos ícones de veículo do pino de "a caminho" (a API devolve só a categoria). Utilitário
 * cobre carro e utilitário leve como a Fiorino; caminhão cobre VUC, 3/4, toco e truck.
 */
export const MAP_VEHICLE_ORDER = ['motorcycle', 'utility', 'van', 'truck', 'semitrailer'] as const

export const MAP_VEHICLE_LABEL: Readonly<Record<(typeof MAP_VEHICLE_ORDER)[number], string>> = {
  motorcycle: 'Moto',
  semitrailer: 'Carreta',
  truck: 'Caminhão',
  utility: 'Utilitário (Fiorino)',
  van: 'Van',
}

/** Nota da legenda da rota numerada: a ordem é a das entregas dele, nunca a do roteiro inteiro. */
export const MAP_ROUTE_LEGEND_NOTE =
  'Os números mostram a ordem das suas entregas na viagem e a linha liga só as suas paradas; entregues mantêm o número, a próxima fica destacada com o veículo.'

/** Glifo de cada status; o de `transit` é o do caminhão genérico (a legenda) — o pino usa o do veículo. */
export const MAP_STATUS_GLYPH: Readonly<Record<MapStatus, readonly string[]>> = {
  delivered: DONE_GLYPH,
  late: ALERT_GLYPH,
  loading: FORKLIFT_GLYPH,
  received: WAREHOUSE_GLYPH,
  returned: RETURN_GLYPH,
  separated: BOX_GLYPH,
  transit: VEHICLE_GLYPH.unknown,
}

/** Categoria desconhecida (servidor novo, tipo novo) desenha o caminhão genérico. */
export function resolveMapVehicleCategory(
  category: string | null | undefined,
): DeliveryVehicleCategory {
  return category !== null && category !== undefined && category in VEHICLE_GLYPH
    ? (category as DeliveryVehicleCategory)
    : 'unknown'
}

type MapGlyphParams = Readonly<{
  status: MapStatus
  vehicleCategory?: string | null | undefined
}>

export function mapStatusGlyph({ status, vehicleCategory }: MapGlyphParams): readonly string[] {
  if (status !== 'transit') return MAP_STATUS_GLYPH[status]

  return VEHICLE_GLYPH[resolveMapVehicleCategory(vehicleCategory)]
}

/** Atrasada vale só para nota em aberto; o resto segue o eixo da separação e da viagem. */
export function toMapStatus(delivery: Delivery, now: Date): MapStatus {
  const { stage } = toDeliveryView(delivery)
  if (stage === 'delivered' || stage === 'returned') return stage
  if (isLate(delivery, now)) return 'late'
  if (stage === 'transit') return 'transit'
  if (delivery.separationStatus === 'loaded') return 'loading'
  if (delivery.separationStatus === 'separated') return 'separated'

  return 'received'
}

/** Título do alfinete: "NF 48213 · A caminho · Atacado Dois Irmãos". */
export function mapMarkerLabel(delivery: Delivery, status: MapStatus): string {
  const client = delivery.recipientName?.trim() ?? ''

  return [
    'NF ' + delivery.number,
    MAP_STATUS_LABEL[status],
    ...(client === '' ? [] : [client]),
  ].join(' · ')
}

export const AUTOMATIC_SCOPE_LEGEND =
  'Mostrando as notas em andamento (no barracão e a caminho). Escolha uma situação para ver as outras.'

type AutomaticScopeParams = Readonly<{ isFiltered: boolean; showingTransit: boolean }>

/** O recorte "só a caminho" é automático: sem a legenda a pessoa acha que as outras notas sumiram. */
export function automaticScopeLegend({
  isFiltered,
  showingTransit,
}: AutomaticScopeParams): string | null {
  return showingTransit && !isFiltered ? AUTOMATIC_SCOPE_LEGEND : null
}
