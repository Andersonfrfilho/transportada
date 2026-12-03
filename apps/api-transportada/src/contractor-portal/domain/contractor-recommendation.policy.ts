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
