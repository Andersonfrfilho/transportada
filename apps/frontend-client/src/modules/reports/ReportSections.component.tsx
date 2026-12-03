/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  DeliverySummaryCounts,
  DeliveryTimes,
  StageDuration,
} from '@/modules/shared/portal.types'
import {
  formatDuration,
  formatMoney,
  formatShortDateTime,
} from '@/modules/shared/reportFormat.service'

const NUMBER = new Intl.NumberFormat('pt-BR')

function percent(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 100)
}

/** Cartões do topo: quantidade e valor do que está no período, entregue e na estrada. */
export function ReportKpis({
  counts,
  times,
}: Readonly<{ counts: DeliverySummaryCounts; times: DeliveryTimes | null }>) {
  const value = times?.value
  const onTime =
    times === null || times.withEstimate === 0 ? null : percent(times.onTime, times.withEstimate)

  return (
    <div className="kpi-grid">
      <div className="kpi">
        <span className="kpi__label">Notas no período</span>
        <span className="kpi__value">{NUMBER.format(counts.total)}</span>
        <span className="kpi__hint">
          {value === undefined ? '—' : `${formatMoney(value.total)} em mercadoria`}
        </span>
      </div>
      <div className="kpi kpi--ready">
        <span className="kpi__label">Entregues</span>
        <span className="kpi__value">{NUMBER.format(counts.delivered)}</span>
        <span className="kpi__hint">
          {percent(counts.delivered, counts.total)}% das notas
          {value === undefined ? '' : ` · ${formatMoney(value.delivered)}`}
        </span>
      </div>
      <div className="kpi kpi--copper">
        <span className="kpi__label">Na estrada agora</span>
        <span className="kpi__value">{NUMBER.format(counts.inTransit)}</span>
        <span className="kpi__hint">
          {value === undefined ? '—' : `${formatMoney(value.inTransit)} em trânsito`}
        </span>
      </div>
      <div className={`kpi ${counts.late > 0 ? 'kpi--alert' : ''}`}>
        <span className="kpi__label">Entregue no prazo</span>
        <span className="kpi__value">{onTime === null ? '—' : `${onTime}%`}</span>
        <span className="kpi__hint">
          {onTime === null
            ? 'As entregas do período ainda não tinham previsão na rota'
            : `${NUMBER.format(times?.onTime ?? 0)} de ${NUMBER.format(times?.withEstimate ?? 0)} com previsão`}
        </span>
      </div>
    </div>
  )
}

const STAGES: readonly (readonly [keyof DeliveryTimes['stages'], string, string])[] = [
  ['issuedToSeparated', 'Emissão → separação', 'Da nota emitida até a carga separada'],
  ['separatedToLoaded', 'Separação → carregamento', 'Da carga separada até subir no veículo'],
  ['loadedToDelivered', 'Carregamento → entrega', 'Do veículo carregado até a entrega'],
]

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
          <StageCard description={description} key={key} label={label} stage={times.stages[key]} />
        ))}
      </ol>
    </section>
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

/** Entregas por dia em barras; cada barra diz o dia e a quantidade ao passar o mouse ou o leitor. */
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
          {days.map((day) => {
            const label = `${day.day.slice(8, 10)}/${day.day.slice(5, 7)}`
            return (
              <li
                aria-label={`${label}: ${day.delivered} entregas`}
                className="bar-chart__bar"
                key={day.day}
                style={{ height: `${Math.max(4, (day.delivered / max) * 100)}%` }}
                title={`${label}: ${NUMBER.format(day.delivered)} entregas`}
              />
            )
          })}
        </ul>
      )}
      {days.length > 0 && (
        <div className="bar-chart__axis">
          <span>{`${days[0]?.day.slice(8, 10)}/${days[0]?.day.slice(5, 7)}`}</span>
          <span>{`${days.at(-1)?.day.slice(8, 10)}/${days.at(-1)?.day.slice(5, 7)}`}</span>
        </div>
      )}
    </section>
  )
}

/** Situação de todas as notas do período, com a parte de cada uma. */
export function ReportStatusTable({ counts }: Readonly<{ counts: DeliverySummaryCounts }>) {
  const rows: readonly (readonly [string, number])[] = [
    ['Entregues', counts.delivered],
    ['A caminho', counts.inTransit],
    ['Em separação', counts.waiting],
    ['Devolvidas', counts.returned],
    ['Atrasadas', counts.late],
    ['Ocorrências em aberto', counts.openOccurrences],
  ]

  return (
    <section aria-label="Situação das notas" className="panel">
      <h2 className="panel__title">Situação das notas</h2>
      <table className="ui-table data-table report-status">
        <thead>
          <tr>
            <th scope="col">Situação</th>
            <th className="cell-number" scope="col">
              Notas
            </th>
            <th className="cell-number" scope="col">
              % do período
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr className="data-table__row" key={label}>
              <td>{label}</td>
              <td className="cell-number">{NUMBER.format(value)}</td>
              <td className="cell-number">{percent(value, counts.total)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
