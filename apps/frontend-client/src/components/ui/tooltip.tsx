/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'
import type { CSSProperties, JSX, ReactNode } from 'react'

import styles from './tooltip.module.css'

type TooltipAlign = 'center' | 'end' | 'start'

type TooltipProps = Readonly<{
  align?: TooltipAlign
  children?: ReactNode
  className?: string | undefined
  /** Texto do balão; também é o nome acessível do alvo, então precisa dizer tudo sozinho. */
  content: string
  style?: CSSProperties
}>

/**
 * Balão que abre por mouse (passar), teclado (foco) e toque (tocar); Esc fecha.
 * O alvo é focável e leva o texto como `aria-label`; o balão é só visual, para o leitor não repetir.
 */
export function Tooltip({
  align = 'center',
  children,
  className,
  content,
  style,
}: TooltipProps): JSX.Element {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <span
      aria-label={content}
      className={`${styles.target}${className === undefined ? '' : ` ${className}`}`}
      onBlur={() => setIsOpen(false)}
      onClick={() => setIsOpen(true)}
      onFocus={() => setIsOpen(true)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setIsOpen(false)
      }}
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
      role="img"
      style={style}
      tabIndex={0}
    >
      {children}
      <span aria-hidden="true" className={`${styles.bubble} ${styles[align]}`} data-open={isOpen}>
        {content}
      </span>
    </span>
  )
}
