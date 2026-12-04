/* Copyright (c) 2026 Ada Technology. MIT License. */

/** Spec 354 B4: as chaves que a empresa liga no painel; sem elas a aba Recomendações não existe. */
export type PortalFeatures = Readonly<{
  assistantEnabled: boolean
  coverageCitiesEnabled: boolean
  inactiveRecipientDays: number
  /** Spec 354 RF-B6: algum cliente da conta tem "Mostrar Coletas no portal" ligado. */
  pickupsEnabled: boolean
  recommendationsEnabled: boolean
}>

export type ServedRecipientSortKey =
  | 'city'
  | 'delivered'
  | 'deliveredValue'
  | 'label'
  | 'lastDeliveredAt'
  | 'lastOrderAt'

export type SortDirection = 'asc' | 'desc'

/** Espelho de `GET /client/me/recommendations/recipients`: nome e cidade, nunca documento; valor é texto decimal. */
export type ServedRecipient = Readonly<{
  city: string | null
  daysSinceLastOrder: number
  delivered: number
  deliveredValue: string
  isInactive: boolean
  label: string | null
  lastDeliveredAt: string | null
  lastOrderAt: string
  pin: Readonly<{ latitude: number; longitude: number }> | null
}>

export type ServedRecipients = Readonly<{
  inactiveDays: number
  page: number
  perPage: number
  rows: readonly ServedRecipient[]
  total: number
}>

export type ServedRecipientsQuery = Readonly<{
  direction: SortDirection
  onlyInactive: boolean
  page: number
  perPage: number
  search: string
  sort: ServedRecipientSortKey
}>

/** Faixa, nunca número: a API não devolve a contagem de viagens. */
export type CoverageFrequency = 'monthly' | 'weekly'

export type CoverageCity = Readonly<{
  city: string
  cityCode: string
  frequency: CoverageFrequency
  state: string
}>
