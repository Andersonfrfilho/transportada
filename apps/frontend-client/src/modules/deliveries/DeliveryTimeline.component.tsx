/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Tooltip } from '@/components/ui/tooltip'
import type { DeliveryEvents } from '@/modules/shared/portal.types'
import { formatDuration, formatShortDateTime } from '@/modules/shared/reportFormat.service'
import { DELIVERY_EVENT_LABEL } from './shared/deliveryEvents.service'
import { buildDeliveryTimeline, crewHeading } from './shared/deliveryTimeline.service'
import type { DeliveryTimeline as DeliveryTimelineData } from './shared/deliveryTimeline.service'

import styles from './DeliveryTimeline.module.css'

type DeliveryTimelineProps = Readonly<{ events: DeliveryEvents }>

function tooltipAlign(index: number, count: number): 'center' | 'end' | 'start' {
  if (count > 1 && index === 0) return 'start'
  if (count > 1 && index === count - 1) return 'end'

  return 'center'
}

/** Barra proporcional: cada faixa ocupa a fatia do tempo total que aquela etapa levou. */
function TimeDiagram({ timeline }: Readonly<{ timeline: DeliveryTimelineData }>) {
  const { segments } = timeline
  const spanHours = segments.reduce((sum, segment) => sum + segment.hours, 0)
  if (segments.length === 0) return null

  return (
    <div className={styles.diagram}>
      <p className={styles.total}>
        <span className="panel__label">Tempo total</span>{' '}
        <strong>{formatDuration(timeline.totalHours)}</strong>
      </p>
      <ul aria-label="Tempo em cada etapa" className={styles.bar}>
        {segments.map((segment, index) => (
          <li
            className={styles.slot}
            key={segment.key}
            style={{
              width: `${spanHours === 0 ? 100 / segments.length : (segment.hours / spanHours) * 100}%`,
            }}
          >
            <Tooltip
              align={tooltipAlign(index, segments.length)}
              className={styles.hit}
              content={`${segment.label}: ${formatDuration(segment.hours)}`}
            >
              <span className={`${styles.segment} ${styles[segment.key]}`} />
            </Tooltip>
          </li>
        ))}
      </ul>
      <ul className={styles.legend}>
        {segments.map((segment) => (
          <li key={segment.key}>
            <span className={`${styles.dot} ${styles[segment.key]}`} />
            <span className={styles.legendLabel}>{segment.label}</span>
            <strong>{formatDuration(segment.hours)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

function CrewLine({
  crew,
  isDelivered,
}: Readonly<{ crew: DeliveryEvents['crew']; isDelivered: boolean }>) {
  if (crew === null) return null

  return (
    <p className={styles.crew}>
      <span className="panel__label">{crewHeading(isDelivered)}</span>{' '}
      {crew.driverName !== null && (
        <>
          <span className="panel__label">Motorista:</span> <strong>{crew.driverName}</strong>
        </>
      )}
      {crew.driverName !== null && crew.vehiclePlate !== null && ' · '}
      {crew.vehiclePlate !== null && (
        <>
          <span className="panel__label">Veículo</span> <strong>{crew.vehiclePlate}</strong>
        </>
      )}
    </p>
  )
}

/** Spec 340 D4: histórico da entrega — equipe, diagrama de tempo e linha vertical dos marcos, do mais antigo ao mais novo. */
export function DeliveryTimeline({ events }: DeliveryTimelineProps) {
  const timeline = buildDeliveryTimeline(events)
  if (timeline.milestones.length === 0) return null
  const isDelivered = timeline.milestones.some((milestone) => milestone.kind === 'delivered')

  return (
    <div className={styles.root}>
      <CrewLine crew={events.crew} isDelivered={isDelivered} />
      <TimeDiagram timeline={timeline} />
      <ol aria-label="Andamento da entrega" className={styles.list}>
        {timeline.milestones.map((milestone) => (
          <li className={`${styles.item} ${styles[milestone.state]}`} key={milestone.kind}>
            <span aria-hidden="true" className={styles.marker} />
            <span className="panel__value">{DELIVERY_EVENT_LABEL[milestone.kind]}</span>
            <time className={styles.when} dateTime={milestone.occurredAt}>
              {formatShortDateTime(milestone.occurredAt)}
            </time>
            {milestone.elapsedHours !== null && (
              <span
                aria-label={`${formatDuration(milestone.elapsedHours)} depois do marco anterior`}
                className={styles.elapsed}
              >
                + {formatDuration(milestone.elapsedHours)}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
