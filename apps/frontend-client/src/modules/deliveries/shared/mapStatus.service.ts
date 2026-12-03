/* Copyright (c) 2026 Ada Technology. MIT License. */
import { ICON_PATHS } from '@/components/ui/icon'
import type { Delivery } from '@/modules/shared/portal.types'
import { isLate } from './deliveryList.service'
import { toDeliveryView } from './deliveryStatus.service'

export type MapStatus = 'delivered' | 'late' | 'returned' | 'separating' | 'transit'

/** Ordem da legenda: o caminho da nota, depois o desvio (atrasada) e os finais. */
export const MAP_STATUS_ORDER: readonly MapStatus[] = [
  'separating',
  'transit',
  'late',
  'delivered',
  'returned',
]

export const MAP_STATUS_LABEL: Readonly<Record<MapStatus, string>> = {
  delivered: 'Entregue',
  late: 'Atrasada',
  returned: 'Devolvida',
  separating: 'Em separação',
  transit: 'A caminho',
}

/** Traçados 24×24 do glifo dentro do alfinete: caixa, caminhão, alerta, check e seta de retorno. */
export const MAP_STATUS_GLYPH: Readonly<Record<MapStatus, readonly string[]>> = {
  delivered: ICON_PATHS.check,
  late: ICON_PATHS.alert,
  returned: ['M9 14 4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'],
  separating: ICON_PATHS.package,
  transit: ICON_PATHS.truck,
}

/** Atrasada vale só para nota em aberto; "recebida" conta como em separação, igual ao filtro da lista. */
export function toMapStatus(delivery: Delivery, now: Date): MapStatus {
  const { stage } = toDeliveryView(delivery)
  if (stage === 'delivered' || stage === 'returned') return stage
  if (isLate(delivery, now)) return 'late'

  return stage === 'transit' ? 'transit' : 'separating'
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
  'Mostrando só as notas a caminho. Escolha uma situação para ver as outras.'

type AutomaticScopeParams = Readonly<{ isFiltered: boolean; showingTransit: boolean }>

/** O recorte "só a caminho" é automático: sem a legenda a pessoa acha que as outras notas sumiram. */
export function automaticScopeLegend({
  isFiltered,
  showingTransit,
}: AutomaticScopeParams): string | null {
  return showingTransit && !isFiltered ? AUTOMATIC_SCOPE_LEGEND : null
}
