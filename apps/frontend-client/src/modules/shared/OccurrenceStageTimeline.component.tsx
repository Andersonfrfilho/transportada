/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Tooltip } from '@/components/ui/tooltip'
import type { OccurrenceStageTiming } from './deliveryTiming.types'
import { STAGE_HELP, STAGE_SHORT_LABELS, minutesText } from './occurrenceStages.service'

import styles from './OccurrenceStageTimeline.module.css'

type OccurrenceStageTimelineProps = Readonly<{
  /** Cada marco mostra "N ocorrências" (relatório); a ocorrência avulsa não precisa repetir "1 ocorrência". */
  hasSampleCount?: boolean
  /** Sem tratativa a etapa "tratativa decidida" não existe: o marco some em vez de aparecer vazio. */
  hasCase?: boolean
  /** Nenhuma ocorrência foi enviada à contratante: as etapas dela dizem que o tipo não passa por ela, em vez de "—". */
  isOutsideContractor?: boolean
  isOverall?: boolean
  /** Quantas ocorrências foram registradas (o marco inicial mostra o número, como os demais). */
  registeredCount?: number
  stages: readonly OccurrenceStageTiming[]
}>

const NUMBER = new Intl.NumberFormat('pt-BR')
const CONTRACTOR_STAGES: ReadonlySet<string> = new Set(['firstResponse', 'deliveredToDriver'])

/** Faixa de marcos: partindo do registro, o tempo médio até cada etapa; "—" apagado quando não há dado. */
export function OccurrenceStageTimeline({
  hasCase = true,
  isOutsideContractor = false,
  hasSampleCount = true,
  isOverall = false,
  registeredCount,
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
        {registeredCount !== undefined && (
          <span className={styles.samples}>
            {NUMBER.format(registeredCount)} {registeredCount === 1 ? 'ocorrência' : 'ocorrências'}
          </span>
        )}
      </li>
      {stages
        .filter((stage) => stage.stage !== 'decision' || hasCase)
        .map((stage) => {
          const isEmpty = stage.averageMinutes === null

          return (
            <li className={styles.step} data-empty={isEmpty} key={stage.stage}>
              <Tooltip className={styles.hit} content={STAGE_HELP[stage.stage]}>
                <span className={styles.label}>{STAGE_SHORT_LABELS[stage.stage]}</span>
              </Tooltip>
              {stage.averageMinutes === null &&
              isOutsideContractor &&
              CONTRACTOR_STAGES.has(stage.stage) ? (
                <span className={styles.outside}>não passa pela contratante</span>
              ) : stage.averageMinutes === null ? (
                <span aria-label="sem registro" className={styles.empty} role="img">
                  —
                </span>
              ) : (
                <strong className={styles.time}>{minutesText(stage.averageMinutes)}</strong>
              )}
              {hasSampleCount && !isEmpty && (
                <span className={styles.samples}>
                  {NUMBER.format(stage.samples)}{' '}
                  {stage.samples === 1 ? 'ocorrência' : 'ocorrências'}
                </span>
              )}
            </li>
          )
        })}
    </ol>
  )
}
