/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import type { PortalTarget } from '@/components/PortalHeader.component'

import styles from './assistant.module.css'
import { cardActionLabel, cardLines, cardTarget, cardTitle } from './assistant.service'
import type { AssistantCard as AssistantCardData } from './assistant.types'

type AssistantCardProps = Readonly<{
  card: AssistantCardData
  onOpen: (target: PortalTarget) => void
}>

/** Um cartão de resposta; "abrir nota" e os demais atalhos levam à tela que já mostra o dado completo. */
export function AssistantCard({ card, onOpen }: AssistantCardProps) {
  const title = cardTitle(card)
  const lines = cardLines(card)
  const target = cardTarget(card)
  const actionLabel = cardActionLabel(card)

  return (
    <article className={styles.card}>
      {title !== '' && <h3 className={styles.cardTitle}>{title}</h3>}
      {lines.length > 0 && (
        <ul className={styles.cardLines}>
          {lines.map((line, index) => (
            <li key={`${index}-${line}`}>{line}</li>
          ))}
        </ul>
      )}
      {target !== null && actionLabel !== null && (
        <Button onClick={() => onOpen(target)} size="sm" type="button" variant="secondary">
          {actionLabel}
        </Button>
      )}
    </article>
  )
}
