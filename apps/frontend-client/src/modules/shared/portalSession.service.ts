/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { PortalTab } from '@/components/PortalHeader.component'
import type { DeliveryPeriod, DeliveryPeriodPreset } from '@/modules/shared/deliveryPeriod.service'

export const PORTAL_SESSION_STORAGE_KEY = 'portal.session'

export type PortalSession = Readonly<{ period: DeliveryPeriod; tab: PortalTab }>

const PORTAL_TABS: Readonly<Record<PortalTab, true>> = {
  charges: true,
  deliveries: true,
  occurrences: true,
  pickups: true,
  profile: true,
  recommendations: true,
  summary: true,
}
const PERIOD_PRESETS: Readonly<Record<DeliveryPeriodPreset, true>> = {
  '7': true,
  '30': true,
  '90': true,
  '365': true,
  custom: true,
}

function isPortalTab(value: unknown): value is PortalTab {
  return typeof value === 'string' && Object.hasOwn(PORTAL_TABS, value)
}

function isDeliveryPeriod(value: unknown): value is DeliveryPeriod {
  if (typeof value !== 'object' || value === null) return false
  const { from, preset, to } = value as Record<string, unknown>
  return (
    typeof from === 'string' &&
    typeof to === 'string' &&
    typeof preset === 'string' &&
    Object.hasOwn(PERIOD_PRESETS, preset)
  )
}

/** Aba e período valem para a sessão da aba do navegador: a recarga por versão nova não os perde. */
export function readPortalSession(storage: Pick<Storage, 'getItem'>): PortalSession | undefined {
  const stored = storage.getItem(PORTAL_SESSION_STORAGE_KEY)
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const { period, tab } = parsed as Record<string, unknown>
    if (!isPortalTab(tab) || !isDeliveryPeriod(period)) return undefined
    return { period, tab }
  } catch {
    return undefined
  }
}

/** Cota cheia ou armazenamento bloqueado só significam que a recarga volta ao início. */
export function writePortalSession(
  storage: Pick<Storage, 'setItem'>,
  session: PortalSession,
): void {
  try {
    storage.setItem(PORTAL_SESSION_STORAGE_KEY, JSON.stringify(session))
  } catch {
    return
  }
}
