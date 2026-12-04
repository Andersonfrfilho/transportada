/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { OccurrenceStageKey, OccurrenceStageTiming } from './deliveryTiming.types'
import { formatDuration } from './reportFormat.service'

const MINUTES_PER_HOUR = 60
const MILLISECONDS_PER_MINUTE = 60_000

export const STAGE_ORDER: readonly OccurrenceStageKey[] = [
  'firstResponse',
  'deliveredToDriver',
  'decision',
  'resolution',
]

/** Rótulo completo (planilha e leitor de tela); a tela usa o curto, com o ponto de partida no título do bloco. */
export const STAGE_LABELS: Readonly<Record<OccurrenceStageKey, string>> = {
  decision: 'Registrada → tratativa decidida',
  deliveredToDriver: 'Registrada → resposta entregue ao motorista',
  firstResponse: 'Registrada → contratante respondeu',
  resolution: 'Registrada → resolvida',
}

export const STAGE_SHORT_LABELS: Readonly<Record<OccurrenceStageKey, string>> = {
  decision: 'Tratativa decidida',
  deliveredToDriver: 'Entregue ao motorista',
  firstResponse: 'Contratante respondeu',
  resolution: 'Resolvida',
}

export const STAGE_HELP: Readonly<Record<OccurrenceStageKey, string>> = {
  decision:
    'Tempo entre o registro da ocorrência e a decisão da tratativa (reentrega, devolução ou outra solução).',
  deliveredToDriver:
    'Tempo entre o registro da ocorrência e o momento em que a resposta da contratante chegou ao motorista.',
  firstResponse:
    'Tempo entre o registro da ocorrência (o aviso à contratante sai na hora) e a primeira resposta dela.',
  resolution:
    'Tempo entre o registro da ocorrência e a primeira vez que ela foi marcada como resolvida.',
}

/** A duração do tempo médio no mesmo formato de todo o relatório ("1 d 21 h", "3 min"). */
export function minutesText(minutes: number): string {
  return formatDuration(minutes / MINUTES_PER_HOUR)
}

type OccurrenceStamps = Readonly<{
  decidedAt: string | null
  deliveredToDriverAt: string | null
  firstResponseAt: string | null
  openedAt: string
  resolvedAt: string | null
}>

function minutesSince(openedAt: string, stamp: string | null): number | null {
  if (stamp === null) return null
  const elapsed = Date.parse(stamp) - Date.parse(openedAt)
  if (!Number.isFinite(elapsed) || elapsed < 0) return null

  return Math.round(elapsed / MILLISECONDS_PER_MINUTE)
}

/** Os carimbos de uma ocorrência viram as mesmas três etapas do relatório (uma amostra cada, ou nenhuma). */
export function buildOccurrenceStageTimings(
  stamps: OccurrenceStamps,
): readonly OccurrenceStageTiming[] {
  const stampByStage: Readonly<Record<OccurrenceStageKey, string | null>> = {
    decision: stamps.decidedAt,
    deliveredToDriver: stamps.deliveredToDriverAt,
    firstResponse: stamps.firstResponseAt,
    resolution: stamps.resolvedAt,
  }

  return STAGE_ORDER.map((stage) => {
    const averageMinutes = minutesSince(stamps.openedAt, stampByStage[stage])

    return { averageMinutes, samples: averageMinutes === null ? 0 : 1, stage }
  })
}
