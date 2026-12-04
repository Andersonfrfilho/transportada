/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B1: a lista dos clientes atendidos da aba Recomendações — página, busca e ordenação por lista fechada.
 */
export const CONTRACTOR_RECOMMENDATION_PAGE_SIZE_DEFAULT = 20
export const CONTRACTOR_RECOMMENDATION_PAGE_SIZE_MAX = 100
export const CONTRACTOR_RECOMMENDATION_SEARCH_MAX_LENGTH = 80

/** A ordenação é uma escolha fechada: o texto da requisição nunca vira SQL. */
export const CONTRACTOR_SERVED_RECIPIENT_SORT_KEYS = [
  'city',
  'delivered',
  'deliveredValue',
  'label',
  'lastDeliveredAt',
  'lastOrderAt',
] as const
export type ContractorServedRecipientSortKey =
  (typeof CONTRACTOR_SERVED_RECIPIENT_SORT_KEYS)[number]

export const CONTRACTOR_SORT_DIRECTIONS = ['asc', 'desc'] as const
export type ContractorSortDirection = (typeof CONTRACTOR_SORT_DIRECTIONS)[number]

/** Do cliente há mais tempo sem pedir ao mais recente: quem esfriou aparece primeiro. */
export const CONTRACTOR_SERVED_RECIPIENT_DEFAULT_SORT: ContractorServedRecipientSortKey =
  'lastOrderAt'
export const CONTRACTOR_SERVED_RECIPIENT_DEFAULT_DIRECTION: ContractorSortDirection = 'asc'

/**
 * B2-SEG (confidencialidade comercial): a cobertura é um agregado da transportadora por cidade, em faixa. Só o servidor
 * conhece a contagem de viagens; para o portal sai a faixa, e cidade com menos viagens que o piso nem aparece.
 */
export const CONTRACTOR_COVERAGE_WINDOW_DAYS = 90
export const CONTRACTOR_COVERAGE_MIN_TRIPS = 3
/** Cidade com um só destinatário identificaria o cliente de outro contratante: o piso é de dois documentos distintos. */
export const CONTRACTOR_COVERAGE_MIN_RECIPIENTS = 2
export const CONTRACTOR_COVERAGE_WEEKLY_MIN_TRIPS = 12
export const CONTRACTOR_COVERAGE_ROW_LIMIT = 200

export const CONTRACTOR_COVERAGE_FREQUENCY = { monthly: 'monthly', weekly: 'weekly' } as const
export type ContractorCoverageFrequency =
  (typeof CONTRACTOR_COVERAGE_FREQUENCY)[keyof typeof CONTRACTOR_COVERAGE_FREQUENCY]

/** `undefined` abaixo do piso: a cidade não é mostrada. */
export function toCoverageFrequency(
  distinctTrips: number,
): ContractorCoverageFrequency | undefined {
  if (distinctTrips < CONTRACTOR_COVERAGE_MIN_TRIPS) return undefined
  return distinctTrips >= CONTRACTOR_COVERAGE_WEEKLY_MIN_TRIPS
    ? CONTRACTOR_COVERAGE_FREQUENCY.weekly
    : CONTRACTOR_COVERAGE_FREQUENCY.monthly
}
