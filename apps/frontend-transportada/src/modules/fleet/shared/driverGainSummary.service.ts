/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { DriverGainKind, FleetDriverGain } from './fleet.types'

export type DriverGainKindTotal = Readonly<{
  count: number
  gains: readonly FleetDriverGain[]
  kind: DriverGainKind
  points: number
}>

/** Spec 352: totais por tipo de ganho, na ordem em que o tipo aparece (mais recente primeiro). */
export function summarizeGainsByKind(
  gains: readonly FleetDriverGain[],
): readonly DriverGainKindTotal[] {
  const totals = new Map<DriverGainKind, FleetDriverGain[]>()
  for (const gain of gains) totals.set(gain.kind, [...(totals.get(gain.kind) ?? []), gain])

  return [...totals].map(([kind, items]) => ({
    count: items.length,
    gains: items,
    kind,
    points: items.reduce((sum, item) => sum + item.points, 0),
  }))
}
