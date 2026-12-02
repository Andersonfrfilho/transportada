/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import { useDriverScoreQuery } from '../queries/useDriverScore.query'
import { summarizeGainsByKind } from '../shared/driverGainSummary.service'
import {
  DRIVER_PENALTY_GROUPS_VISIBLE,
  groupPenaltiesByDay,
  summarizePenaltiesByReason,
} from '../shared/driverPenaltyGroups.service'
import styles from '../styles/fleet.module.css'
import { DriverScoreBadge } from './DriverScoreBadge.component'

type DriverScoreSectionProps = Readonly<{ driverId: string }>

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('pt-BR')
}

/**
 * Spec 159 RF10 (P5): a nota e o porquê dela, na ficha do motorista. A ficha abre num painel lateral
 * estreito e a nota pode ter dezenas de penalidades: o resumo por motivo fica à vista e o detalhe
 * vai agrupado por dia, cada dia recolhido (`<details>`, o mesmo primitivo do `DriverStopCard`).
 */
export function DriverScoreSection({ driverId }: DriverScoreSectionProps) {
  const { t } = useTranslation('fleet')
  const [showAll, setShowAll] = useState(false)
  const scoreQuery = useDriverScoreQuery({ driverId })
  const penalties = scoreQuery.data?.penalties ?? []
  const gainTotals = summarizeGainsByKind(scoreQuery.data?.gains ?? [])
  const totals = summarizePenaltiesByReason(penalties)
  const gainPoints = gainTotals.reduce((sum, total) => sum + total.points, 0)
  const penaltyPoints = totals.reduce((sum, total) => sum + total.points, 0)
  const isCapped = gainPoints - penaltyPoints > 0
  const groups = groupPenaltiesByDay(penalties)
  const visibleGroups = showAll ? groups : groups.slice(0, DRIVER_PENALTY_GROUPS_VISIBLE)
  const hiddenDays = groups.length - visibleGroups.length

  return (
    <fieldset className={styles.fieldGroup}>
      <legend>{t('driverScoreSectionTitle')}</legend>
      <p className={styles.hint}>{t('driverScoreSectionHint')}</p>
      <DriverScoreBadge score={scoreQuery.data?.score ?? null} />
      <h3 className={styles.penaltyTitle}>{t('driverGainsTitle')}</h3>
      {isCapped ? <p className={styles.hint}>{t('driverGainsCapped')}</p> : null}
      {gainTotals.length === 0 ? (
        <p className={styles.hint}>{t('driverGainsEmpty')}</p>
      ) : (
        <ul className={styles.penaltyList}>
          {gainTotals.map((total) => (
            <li className={styles.penaltyItem} key={total.kind}>
              <details className={styles.penaltyDayDetails}>
                <summary>
                  <span className={styles.penaltySummaryLine}>
                    <span>
                      {t(`gainKind.${total.kind}`)} · {t('penaltyCount', { count: total.count })}
                    </span>
                    <span className={styles.penaltyPoints}>
                      {t('gainPoints', { points: total.points })}
                    </span>
                  </span>
                </summary>
                <ul className={styles.penaltyList}>
                  {total.gains.map((gain) => (
                    <li key={`${gain.tripDocumentId}-${gain.kind}`}>
                      <span className={styles.hint}>
                        {t('gainMeta', {
                          deliveredAt: formatDate(gain.deliveredAt),
                          documentNumber: gain.documentNumber,
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
      <h3 className={styles.penaltyTitle}>{t('driverPenaltiesTitle')}</h3>
      {penalties.length === 0 ? (
        <p className={styles.hint}>{t('driverPenaltiesEmpty')}</p>
      ) : (
        <>
          <ul className={styles.penaltyList}>
            {totals.map((total) => (
              <li className={styles.penaltyItem} key={total.reason}>
                <span className={styles.penaltyHeadline}>
                  <span>
                    {t(`penaltyReason.${total.reason}`)} ·{' '}
                    {t('penaltyCount', { count: total.count })}
                  </span>
                  <span className={styles.penaltyPoints}>
                    {t('penaltyPoints', { points: total.points })}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <h4 className={styles.penaltySubtitle}>{t('penaltyByDayTitle')}</h4>
          <ul className={styles.penaltyList}>
            {visibleGroups.map((group) => (
              <li className={styles.penaltyItem} key={`${group.dayKey}-${group.reason}`}>
                <details className={styles.penaltyDayDetails}>
                  <summary>
                    <span className={styles.penaltySummaryLine}>
                      <span>
                        {formatDate(group.deliveredAt)} · {t(`penaltyReason.${group.reason}`)} ·{' '}
                        {t('penaltyCount', { count: group.penalties.length })}
                      </span>
                      <span className={styles.penaltyPoints}>
                        {t('penaltyPoints', { points: group.points })}
                      </span>
                    </span>
                  </summary>
                  <ul className={styles.penaltyList}>
                    {group.penalties.map((penalty) => (
                      <li key={`${penalty.tripDocumentId}-${penalty.reason}`}>
                        <span className={styles.hint}>
                          {t('penaltyMeta', {
                            deliveredAt: formatDate(penalty.deliveredAt),
                            documentNumber: penalty.documentNumber,
                            expiresAt: formatDate(penalty.expiresAt),
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
          {hiddenDays > 0 ? (
            <Button onClick={() => setShowAll(true)} type="button" variant="ghost">
              {t('penaltyShowAll', { count: groups.length })}
            </Button>
          ) : null}
        </>
      )}
    </fieldset>
  )
}
