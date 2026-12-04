/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Tooltip } from '@/components/ui/tooltip'
import type { OccurrenceStageTiming } from './deliveryTiming.types'
import { STAGE_HELP, STAGE_SHORT_LABELS, minutesText } from './occurrenceStages.service'

import styles from './OccurrenceStageTimeline.module.css'

type OccurrenceStageTimelineProps = Readonly<{
  /** Cada marco mostra "N ocorrências" (relatório); a ocorrência avulsa não precisa repetir "1 ocorrência". */
  hasSampleCount?: boolean
  /** Tipo sem tratativa: o marco existe (as colunas alinham entre os tipos), mas fica apagado. */
  hasCase?: boolean
  isOverall?: boolean
  stages: readonly OccurrenceStageTiming[]
}>

const NUMBER = new Intl.NumberFormat('pt-BR')

/** Faixa de marcos: partindo do registro, o tempo médio até cada etapa; "—" apagado quando não há dado. */
export function OccurrenceStageTimeline({
  hasCase = true,
  hasSampleCount = true,
  isOverall = false,
  stages,
}: OccurrenceStageTimelineProps) {
  return (
    <ol
      aria-label="Tempo desde o registro"
      className={`${styles.steps} ${isOverall ? styles.overall : ''}`}
    >
      <li className={`${styles.step} ${styles.start}`}>
        <span className={styles.label}>Registrada</span>
        <span aria-hidden="true" className={styles.dot} />
      </li>
      {stages.map((stage) => {
        const isUnavailable = stage.stage === 'decision' && !hasCase
        const isEmpty = stage.averageMinutes === null || isUnavailable

        return (
          <li className={styles.step} data-empty={isEmpty} key={stage.stage}>
            <Tooltip className={styles.hit} content={STAGE_HELP[stage.stage]}>
              <span className={styles.label}>{STAGE_SHORT_LABELS[stage.stage]}</span>
            </Tooltip>
            {stage.averageMinutes === null || isUnavailable ? (
              <span aria-label="sem registro" className={styles.empty} role="img">
                —
              </span>
            ) : (
              <strong className={styles.time}>{minutesText(stage.averageMinutes)}</strong>
            )}
            {hasSampleCount && !isEmpty && (
              <span className={styles.samples}>
                {NUMBER.format(stage.samples)} {stage.samples === 1 ? 'ocorrência' : 'ocorrências'}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
