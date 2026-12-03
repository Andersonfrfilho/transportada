/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { DeliveryEventKind, DeliveryEvents } from '@/modules/shared/portal.types'

const MS_PER_HOUR = 3_600_000

export type TimelineMilestone = Readonly<{
  /** Horas desde o marco anterior; `null` no primeiro. */
  elapsedHours: number | null
  kind: DeliveryEventKind
  occurredAt: string
  state: 'current' | 'done' | 'returned'
}>

export type TimeSegmentKey =
  | 'arrivedToDelivered'
  | 'loadedToArrived'
  | 'receivedToSeparated'
  | 'separatedToLoaded'

export type TimeSegment = Readonly<{
  hours: number
  key: TimeSegmentKey
  label: string
}>

export type DeliveryTimeline = Readonly<{
  milestones: readonly TimelineMilestone[]
  segments: readonly TimeSegment[]
  /** Do primeiro ao último marco registrado. */
  totalHours: number
}>

const SEGMENT_STAGES: readonly (readonly [
  TimeSegmentKey,
  DeliveryEventKind,
  DeliveryEventKind,
  string,
])[] = [
  ['receivedToSeparated', 'received', 'separated', 'Recebida → Separada'],
  ['separatedToLoaded', 'separated', 'loaded', 'Separada → Embarcada'],
  ['loadedToArrived', 'loaded', 'arrived', 'Embarcada → Chegou'],
  ['arrivedToDelivered', 'arrived', 'delivered', 'Chegou → Entregue'],
]

function hoursBetween(from: string, to: string): number {
  return Math.max(0, (Date.parse(to) - Date.parse(from)) / MS_PER_HOUR)
}

function stateOf(kind: DeliveryEventKind, isLast: boolean): TimelineMilestone['state'] {
  if (kind === 'returned') return 'returned'
  if (kind === 'delivered' || !isLast) return 'done'

  return 'current'
}

/** Marcos do mais antigo ao mais novo, com o tempo entre marcos consecutivos e as faixas do diagrama. */
export function buildDeliveryTimeline(events: DeliveryEvents): DeliveryTimeline {
  const ordered = events.events
    .filter((event) => !Number.isNaN(Date.parse(event.occurredAt)))
    .sort((left, right) => Date.parse(left.occurredAt) - Date.parse(right.occurredAt))
  const milestones = ordered.map((event, index): TimelineMilestone => {
    const previous = ordered[index - 1]

    return {
      elapsedHours:
        previous === undefined ? null : hoursBetween(previous.occurredAt, event.occurredAt),
      kind: event.kind,
      occurredAt: event.occurredAt,
      state: stateOf(event.kind, index === ordered.length - 1),
    }
  })
  const at = new Map(ordered.map((event) => [event.kind, event.occurredAt]))
  const segments = SEGMENT_STAGES.flatMap(([key, from, to, label]): TimeSegment[] => {
    const start = at.get(from)
    const end = at.get(to)

    return start === undefined || end === undefined
      ? []
      : [{ hours: hoursBetween(start, end), key, label }]
  })
  const first = ordered[0]
  const last = ordered.at(-1)

  return {
    milestones,
    segments,
    totalHours:
      first === undefined || last === undefined
        ? 0
        : hoursBetween(first.occurredAt, last.occurredAt),
  }
}

/** "Entregue por" quando a nota já foi entregue; senão a equipe está em rota com a carga. */
export function crewHeading(isDelivered: boolean): string {
  return isDelivered ? 'Entregue por' : 'Em rota com'
}
