/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { CSSProperties } from 'react'

type DeliveryProgressBarProps = Readonly<{ label: string; percent: number }>

/** Spec 348 D16: a barra cresce de zero ao montar e ao mudar; o CSS desliga isso em `prefers-reduced-motion`. */
export function DeliveryProgressBar({ label, percent }: DeliveryProgressBarProps) {
  return (
    <div className="progress">
      <div
        aria-label={label}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={percent}
        className="progress__track"
        role="progressbar"
      >
        <div className="progress__fill" style={{ '--pct': `${percent}%` } as CSSProperties} />
      </div>
      <span className="progress__value">{percent}%</span>
    </div>
  )
}
