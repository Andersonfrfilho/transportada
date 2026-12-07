/* Copyright (c) 2026 Ada Technology. MIT License. */
import { toDeliveryView } from '@/modules/deliveries/shared/deliveryStatus.service'
import type {
  Delivery,
  DeliveryPage,
  DeliveryPeriodQuery,
  DeliverySummaryCounts,
} from '@/modules/shared/portal.types'

/** Spec 348 D13: o que o contador/filtro de situação aceita. `late` atravessa as etapas (D15). */
export type DeliveryStatusFilter =
  | 'all'
  | 'delivered'
  | 'late'
  | 'returned'
  | 'separating'
  | 'transit'

export const PAGE_SIZE = 50

/**
 * Spec 348 D14: o andamento (%) sai só da situação que o portal já recebe. A carga a caminho vale 50%
 * e cresce até 95% com a fração do trajeto já percorrida (`routeFraction`, 0 a 1), quando houver
 * posição; sem ela fica em 50%. A regra mora só aqui.
 */
export function deliveryProgress(delivery: Delivery, routeFraction: number | null = null): number {
  const { stage } = toDeliveryView(delivery)
  if (stage === 'delivered' || stage === 'returned') return 100
  if (stage === 'transit') {
    if (routeFraction === null || Number.isNaN(routeFraction)) return 50
    return Math.round(50 + Math.min(Math.max(routeFraction, 0), 1) * 45)
  }
  if (stage === 'separating') return delivery.separationStatus === 'loaded' ? 50 : 30
  return 10
}

/** Spec 348 D15: previsão vencida e nota ainda não entregue nem devolvida. */
export function isLate(delivery: Delivery, now: Date): boolean {
  const { stage } = toDeliveryView(delivery)
  if (stage === 'delivered' || stage === 'returned') return false
  if (delivery.estimatedArrivalAt === null) return false

  return Date.parse(delivery.estimatedArrivalAt) < now.getTime()
}

export function matchesStatus(
  delivery: Delivery,
  status: DeliveryStatusFilter,
  now: Date,
): boolean {
  if (status === 'all') return true
  if (status === 'late') return isLate(delivery, now)
  const { stage } = toDeliveryView(delivery)
  if (status === 'separating') return stage === 'separating' || stage === 'received'

  return stage === status
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

export function destinationLabel(delivery: Delivery): string {
  const city = delivery.destinationCity
  const state = delivery.destinationState
  if (city !== null && state !== null) return `${city}/${state}`

  return city ?? state ?? ''
}

export function matchesSearch(delivery: Delivery, search: string): boolean {
  const term = normalize(search.trim())
  if (term === '') return true
  const haystack = normalize(
    [
      `${delivery.number}/${delivery.series}`,
      delivery.recipientName ?? '',
      destinationLabel(delivery),
    ].join(' '),
  )

  return haystack.includes(term)
}

/** Atrasadas primeiro; depois a previsão mais próxima; sem previsão por último (D13.4). */
export function sortDeliveries(deliveries: readonly Delivery[], now: Date): readonly Delivery[] {
  return [...deliveries].sort((a, b) => {
    const lateDiff = Number(isLate(b, now)) - Number(isLate(a, now))
    if (lateDiff !== 0) return lateDiff
    const aTime = a.estimatedArrivalAt === null ? Infinity : Date.parse(a.estimatedArrivalAt)
    const bTime = b.estimatedArrivalAt === null ? Infinity : Date.parse(b.estimatedArrivalAt)
    if (aTime === bTime) return 0

    return aTime < bTime ? -1 : 1
  })
}

export type DeliveryCounters = Readonly<{
  delivered: number
  late: number
  returned: number
  separating: number
  transit: number
}>

export function countDeliveries(deliveries: readonly Delivery[], now: Date): DeliveryCounters {
  const count = (status: DeliveryStatusFilter) =>
    deliveries.filter((delivery) => matchesStatus(delivery, status, now)).length

  return {
    delivered: count('delivered'),
    late: count('late'),
    returned: count('returned'),
    separating: count('separating'),
    transit: count('transit'),
  }
}

/** Média do andamento das notas do filtro de período (D13.2), em % inteiro; lista vazia dá 0. */
export function overallProgress(deliveries: readonly Delivery[]): number {
  if (deliveries.length === 0) return 0
  const sum = deliveries.reduce((total, delivery) => total + deliveryProgress(delivery), 0)

  return Math.round(sum / deliveries.length)
}

/** Spec 353: os contadores da lista vêm do servidor, sobre todas as notas do período — não só as páginas carregadas. */
export function toDeliveryCounters(counts: DeliverySummaryCounts): DeliveryCounters {
  return {
    delivered: counts.delivered,
    late: counts.late,
    returned: counts.returned,
    separating: counts.waiting,
    transit: counts.inTransit,
  }
}

/** Parte do período já concluída (entregue ou devolvida), em porcentagem inteira. */
export function completedShare(counts: DeliverySummaryCounts): number {
  if (counts.total === 0) return 0

  return Math.round(((counts.delivered + counts.returned) / counts.total) * 100)
}

/**
 * Situação e busca filtram no servidor, então um filtro sem resultado devolve zero linhas. Com
 * filtro ativo o painel (resumo, filtros, "Nenhuma nota com esses filtros") continua na tela:
 * esconder tudo deixava a pessoa sem como limpar o filtro (página em branco com "Atrasadas").
 */
export function showsDeliveryPanels(input: {
  readonly activeFilters: number
  readonly rowCount: number
}): boolean {
  return input.rowCount > 0 || input.activeFilters > 0
}

/** Teto de páginas da exportação: protege contra cursor que nunca termina (100 notas por página). */
export const EXPORT_MAX_PAGES = 500

type DeliveryPageReader = (input: {
  readonly cursor: string | null
  readonly period: DeliveryPeriodQuery
  readonly search?: string
  readonly status?: string
}) => Promise<DeliveryPage>

/**
 * A planilha leva TODAS as notas do período e dos filtros, não só as páginas já carregadas na
 * tela: percorre o cursor do servidor até o fim, sem repetir nota que mudou de página no meio.
 */
export async function fetchAllDeliveries(
  readPage: DeliveryPageReader,
  period: DeliveryPeriodQuery,
  filter: Readonly<{ search?: string; status?: string }>,
  onProgress?: (loaded: number) => void,
): Promise<readonly Delivery[]> {
  const seen = new Set<string>()
  const all: Delivery[] = []
  let cursor: string | null = null
  for (let index = 0; index < EXPORT_MAX_PAGES; index += 1) {
    const page: DeliveryPage = await readPage({
      cursor,
      period,
      ...(filter.search === undefined ? {} : { search: filter.search }),
      ...(filter.status === undefined ? {} : { status: filter.status }),
    })
    for (const delivery of page.deliveries) {
      if (seen.has(delivery.accessKey)) continue
      seen.add(delivery.accessKey)
      all.push(delivery)
    }
    onProgress?.(all.length)
    if (page.nextCursor === null || page.nextCursor === cursor) return all
    cursor = page.nextCursor
  }
  throw new Error('EXPORT_TOO_MANY_PAGES')
}

/** Texto do progresso da exportação: "Exportando 400 de 1653 notas" (sem total, só a contagem). */
export function exportProgressText(loaded: number, total: number | null): string {
  if (total === null || total < loaded) return `Exportando ${loaded} notas…`

  return `Exportando ${loaded} de ${total} notas…`
}
