/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'

import { MAX_PERIOD_DAYS } from './deliveryPeriod.service'
import type { DeliveryPeriod, DeliveryPeriodPreset } from './deliveryPeriod.service'

const PRESET_LABELS: Record<DeliveryPeriodPreset, string> = {
  '7': 'Últimos 7 dias',
  '30': 'Últimos 30 dias',
  '90': 'Últimos 90 dias',
  '365': 'Último ano',
  custom: 'Personalizado',
}

type PeriodSelectorProps = Readonly<{
  isValid: boolean
  onChange: (period: DeliveryPeriod) => void
  period: DeliveryPeriod
}>

/** Spec 353: o período é do servidor — a lista e o resumo leem o mesmo, e nota em andamento entra sempre. */
export function PeriodSelector({ isValid, onChange, period }: PeriodSelectorProps) {
  return (
    <div className="filters">
      <div className="field">
        <span className="field__label">Período</span>
        <Select
          ariaLabel="Período"
          onChange={(value) => onChange({ ...period, preset: value as DeliveryPeriodPreset })}
          options={(Object.keys(PRESET_LABELS) as DeliveryPeriodPreset[]).map((key) => ({
            label: PRESET_LABELS[key],
            value: key,
          }))}
          value={period.preset}
        />
      </div>
      {period.preset === 'custom' && (
        <>
          <div className="field">
            <label className="field__label" htmlFor="period-from">
              De
            </label>
            <Input
              id="period-from"
              onChange={(event) => onChange({ ...period, from: event.target.value })}
              type="date"
              value={period.from}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="period-to">
              Até
            </label>
            <Input
              id="period-to"
              onChange={(event) => onChange({ ...period, to: event.target.value })}
              type="date"
              value={period.to}
            />
          </div>
          {!isValid && (
            <p className="page__subtitle" role="alert">
              Informe início e fim, com o fim depois do início e no máximo {MAX_PERIOD_DAYS} dias.
            </p>
          )}
        </>
      )}
    </div>
  )
}
