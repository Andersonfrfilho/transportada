/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { DriverPenaltyReason, FleetDriverPenalty } from './fleet.types'

/** Quantos dias aparecem de início na ficha; o resto abre com "Ver todos os dias". */
export const DRIVER_PENALTY_GROUPS_VISIBLE = 5

export type DriverPenaltyReasonTotal = Readonly<{
  count: number
  points: number
  reason: DriverPenaltyReason
}>

export type DriverPenaltyDayGroup = Readonly<{
  /** Data da entrega (ISO do primeiro item do dia) — formatada na tela. */
  deliveredAt: string
  /** `AAAA-MM-DD` local, chave estável do grupo. */
  dayKey: string
  penalties: readonly FleetDriverPenalty[]
  points: number
  reason: DriverPenaltyReason
}>

function dayKeyOf(value: string): string {
  const date = new Date(value)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Totais por motivo, na ordem em que o motivo aparece (mais recente primeiro). */
export function summarizePenaltiesByReason(
  penalties: readonly FleetDriverPenalty[],
): readonly DriverPenaltyReasonTotal[] {
  const totals = new Map<DriverPenaltyReason, { count: number; points: number }>()
  for (const penalty of penalties) {
    const current = totals.get(penalty.reason) ?? { count: 0, points: 0 }
    totals.set(penalty.reason, {
      count: current.count + 1,
      points: current.points + penalty.points,
    })
  }
  return [...totals].map(([reason, total]) => ({ ...total, reason }))
}

/** Uma linha por dia e motivo: dezenas de notas do mesmo dia viram um grupo só. */
export function groupPenaltiesByDay(
  penalties: readonly FleetDriverPenalty[],
): readonly DriverPenaltyDayGroup[] {
  const groups = new Map<string, FleetDriverPenalty[]>()
  for (const penalty of penalties) {
    const key = `${dayKeyOf(penalty.deliveredAt)}|${penalty.reason}`
    groups.set(key, [...(groups.get(key) ?? []), penalty])
  }
  return [...groups]
    .map(([key, items]) => {
      const [first] = items
      return {
        dayKey: key.split('|')[0] ?? '',
        deliveredAt: first?.deliveredAt ?? '',
        penalties: items,
        points: items.reduce((sum, item) => sum + item.points, 0),
        reason: first?.reason ?? 'late_proof',
      } satisfies DriverPenaltyDayGroup
    })
    .sort((a, b) => b.dayKey.localeCompare(a.dayKey))
}
