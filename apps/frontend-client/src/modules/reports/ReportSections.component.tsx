/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import type { OccurrenceStages } from '@/modules/shared/deliveryTiming.types'
import { OccurrenceStageTimeline } from '@/modules/shared/OccurrenceStageTimeline.component'
import type {
  DeliverySummaryCounts,
  DeliveryTimes,
  StageDuration,
} from '@/modules/shared/portal.types'
import { Tooltip } from '@/components/ui/tooltip'
import {
  formatDuration,
  formatMoney,
  formatShortDateTime,
} from '@/modules/shared/reportFormat.service'
import { BreakdownTable, downloadBreakdownCsv } from './BreakdownTable.component'
import type { BreakdownTableData } from './breakdownTables.service'
import { minutesText } from '@/modules/shared/occurrenceStages.service'
import { buildOccurrenceStageTable } from './timingTables.service'

const NUMBER = new Intl.NumberFormat('pt-BR')

const STAGES: readonly (readonly [keyof DeliveryTimes['stages'], string, string])[] = [
  ['issuedToSeparated', 'Emissão → separação', 'Da nota emitida até a carga separada'],
  ['separatedToLoaded', 'Separação → carregamento', 'Da carga separada até subir no veículo'],
  [
    'loadedToArrived',
    'Carregamento → chegada',
    'Do veículo carregado até o motorista chegar ao cliente',
  ],
  [
    'arrivedToDelivered',
    'Chegada → entrega',
    'Do “cheguei” ao “entreguei” do motorista (mesma conta do Tempo no cliente)',
  ],
]

/** A tabela do bloco: uma linha por etapa, com a média e quantas notas entraram na conta. */
export function buildStageTimesTable(times: DeliveryTimes): BreakdownTableData {
  return {
    columns: ['Etapa', 'Tempo médio', 'Notas'],
    fileName: 'tempo-medio-por-etapa',
    note: 'Nota sem carimbo nos dois lados da etapa, ou com os dois no mesmo instante, fica fora da média.',
    rows: [
      ...STAGES.map(([key, label]) => stageRow(label, times.stages[key])),
      stageRow('Emissão → entrega (total)', times.stages.issuedToDelivered),
    ],
    title: 'Tempo por etapa',
  }
}

function stageRow(label: string, stage: StageDuration): string[] {
  return [
    label,
    stage.samples > 0 ? formatDuration(stage.hours) : 'sem registro ainda',
    NUMBER.format(stage.samples),
  ]
}

function StageCard({
  description,
  label,
  stage,
}: Readonly<{ description: string; label: string; stage: StageDuration }>) {
  return (
    <li className="stage-time">
      <span className="stage-time__label">{label}</span>
      <strong className="stage-time__value">{formatDuration(stage.hours)}</strong>
      <span className="stage-time__hint">
        {description}
        {stage.samples > 0 ? ` · média de ${NUMBER.format(stage.samples)} notas` : ''}
      </span>
    </li>
  )
}

/** Tempo médio de cada etapa do processo e o tempo total, da emissão à entrega. */
export function ReportStageTimes({ times }: Readonly<{ times: DeliveryTimes }>) {
  const total = times.stages.issuedToDelivered

  return (
    <>
      <section aria-label="Tempo médio por etapa" className="panel">
        <div className="map-panel__head">
          <h2 className="panel__title">Tempo médio por etapa</h2>
          <span className="map-panel__count">
            Duração total média: <strong>{formatDuration(total.hours)}</strong>
            {total.samples > 0 ? ` (${NUMBER.format(total.samples)} notas entregues)` : ''}
          </span>
        </div>
        <ol className="stage-times">
          {STAGES.map(([key, label, description]) => (
            <StageCard
              description={description}
              key={key}
              label={label}
              stage={times.stages[key]}
            />
          ))}
        </ol>
      </section>
      <BreakdownTable table={buildStageTimesTable(times)} />
    </>
  )
}

/** Quando as notas em aberto devem terminar: previsão da rota ou média do período. */
export function ReportForecast({ times }: Readonly<{ times: DeliveryTimes }>) {
  const { forecast } = times

  return (
    <section aria-label="Previsão de conclusão" className="panel">
      <h2 className="panel__title">Previsão de conclusão</h2>
      <dl className="forecast-grid">
        <div>
          <dt>Notas em aberto</dt>
          <dd>{NUMBER.format(forecast.open)}</dd>
        </div>
        <div>
          <dt>Tempo restante médio</dt>
          <dd>{formatDuration(forecast.remainingHours)}</dd>
        </div>
        <div>
          <dt>Todas concluídas até</dt>
          <dd>
            {forecast.completesBy === null ? '—' : `≈ ${formatShortDateTime(forecast.completesBy)}`}
          </dd>
        </div>
        <div className={forecast.overdue > 0 ? 'forecast-grid__alert' : undefined}>
          <dt>Já passaram da previsão</dt>
          <dd>{NUMBER.format(forecast.overdue)}</dd>
        </div>
      </dl>
      <p className="panel__label">
        Vale a previsão da rota quando a transportadora a registrou; sem ela, a conta usa o tempo
        médio de entrega das notas deste período.
      </p>
    </section>
  )
}

const CHART_HEIGHT = 120

function formatDayLabel(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`
}

/** "terça-feira, 02/12 · 373 entregas" — o meio-dia evita virar o dia por causa do fuso. */
function describeDay(day: string, delivered: number): string {
  const weekday = new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long' })

  return `${weekday}, ${formatDayLabel(day)} · ${NUMBER.format(delivered)} ${delivered === 1 ? 'entrega' : 'entregas'}`
}

function tooltipAlign(index: number, count: number): 'center' | 'end' | 'start' {
  if (index < count * 0.15) return 'start'
  if (index >= count * 0.85) return 'end'

  return 'center'
}

/** Entregas por dia em barras; cada barra abre um balão com o dia e a quantidade (mouse, foco e toque). */
export function ReportDailyChart({ times }: Readonly<{ times: DeliveryTimes }>) {
  const days = times.daily
  const max = Math.max(1, ...days.map((day) => day.delivered))

  return (
    <section aria-label="Entregas por dia" className="panel">
      <div className="map-panel__head">
        <h2 className="panel__title">Entregas por dia</h2>
        <span className="map-panel__count">maior dia: {NUMBER.format(max)} entregas</span>
      </div>
      {days.length === 0 ? (
        <p className="map-panel__empty">Nenhuma entrega registrada no período.</p>
      ) : (
        <ul className="bar-chart" style={{ height: CHART_HEIGHT }}>
          {days.map((day, index) => (
            <li className="bar-chart__slot" key={day.day}>
              <Tooltip
                align={tooltipAlign(index, days.length)}
                className="bar-chart__hit"
                content={describeDay(day.day, day.delivered)}
              >
                <span
                  className="bar-chart__bar"
                  style={{ height: `${Math.max(4, (day.delivered / max) * 100)}%` }}
                />
              </Tooltip>
            </li>
          ))}
        </ul>
      )}
      {days.length > 0 && (
        <div className="bar-chart__axis">
          <span>{formatDayLabel(days[0]?.day ?? '')}</span>
          <span>{formatDayLabel(days.at(-1)?.day ?? '')}</span>
        </div>
      )}
    </section>
  )
}

type OccurrenceTypeCount = DeliverySummaryCounts['occurrencesByType'][number]

function OpenPill({ count, minutes }: Readonly<{ count: number; minutes: number | null }>) {
  if (count === 0) return null

  return (
    <span className="occurrence-type__open">
      <strong>{NUMBER.format(count)}</strong> em aberto
      {minutes === null ? null : (
        <>
          {' · há '}
          <strong>{minutesText(minutes)}</strong> em média
        </>
      )}
    </span>
  )
}

type ReportOccurrenceTypesProps = Readonly<{
  /** Clicar no tipo abre a aba Ocorrências já filtrada por ele. */
  onSelectType?: (typeName: string) => void
  stages?: OccurrenceStages | undefined
  types: readonly OccurrenceTypeCount[]
}>

/** Ocorrências do período: o tempo médio de cada etapa no geral e, logo abaixo, tipo por tipo. */
export function ReportOccurrenceTypes({ onSelectType, stages, types }: ReportOccurrenceTypesProps) {
  const total = types.reduce((sum, type) => sum + type.total, 0)
  const max = Math.max(1, ...types.map((type) => type.total))
  const timingByType = new Map((stages?.types ?? []).map((timing) => [timing.typeName, timing]))

  return (
    <section aria-label="Ocorrências por tipo" className="panel">
      <div className="map-panel__head">
        <h2 className="panel__title">Ocorrências por tipo</h2>
        <span className="map-panel__count">{NUMBER.format(total)} no período</span>
        {stages !== undefined && (
          <Button
            disabled={stages.types.length === 0}
            onClick={() => downloadBreakdownCsv(buildOccurrenceStageTable(stages))}
            type="button"
            variant="secondary"
          >
            Exportar planilha
          </Button>
        )}
      </div>
      {stages !== undefined && types.length > 0 && (
        <div className="occurrence-overall">
          <p className="panel__label">Tempo médio de todas as ocorrências do período</p>
          <OccurrenceStageTimeline
            hasCase={stages.types.some((timing) => timing.hasCase)}
            isOutsideContractor={stages.overall.contractorSentCount === 0}
            isOverall
            registeredCount={total}
            stages={stages.overall.stages}
          />
          <OpenPill
            count={stages.overall.openCount}
            minutes={stages.overall.openAverageAgeMinutes}
          />
        </div>
      )}
      {types.length === 0 ? (
        <p className="map-panel__empty">Nenhuma ocorrência nas suas notas neste período.</p>
      ) : (
        <ul className="occurrence-types">
          {types.map((type) => {
            const timing = timingByType.get(type.typeName)

            return (
              <li className="occurrence-type" key={type.typeName}>
                {onSelectType === undefined ? (
                  <span>{type.typeName}</span>
                ) : (
                  <button
                    className="occurrence-type__name"
                    onClick={() => onSelectType(type.typeName)}
                    title="Ver as ocorrências deste tipo"
                    type="button"
                  >
                    {type.typeName} ›
                  </button>
                )}
                <span className="occurrence-type__track" aria-hidden="true">
                  <span
                    className="occurrence-type__bar"
                    style={{ display: 'block', width: `${(type.total / max) * 100}%` }}
                  />
                </span>
                <span className="occurrence-type__count">
                  <strong>{NUMBER.format(type.total)}</strong> · {NUMBER.format(type.resolved)}{' '}
                  {type.resolved === 1 ? 'resolvida' : 'resolvidas'}
                  {type.totalValue === null ? null : (
                    <>
                      {' · '}
                      <strong>{formatMoney(type.totalValue)}</strong> em notas
                    </>
                  )}
                  {type.averageResolutionHours === null ? null : (
                    <>
                      {' · resolvida em média em '}
                      <strong>{formatDuration(type.averageResolutionHours)}</strong>
                    </>
                  )}
                </span>
                {timing !== undefined && (
                  <div className="occurrence-type__details">
                    <OccurrenceStageTimeline
                      hasCase={timing.hasCase}
                      isOutsideContractor={timing.contractorSentCount === 0}
                      registeredCount={type.total}
                      stages={timing.stages}
                    />
                    <OpenPill count={timing.openCount} minutes={timing.openAverageAgeMinutes} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
