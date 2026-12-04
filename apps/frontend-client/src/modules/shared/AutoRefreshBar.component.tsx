/* Copyright (c) 2026 Ada Technology. MIT License. */
import { type QueryKey, useIsFetching } from '@tanstack/react-query'

import { Icon } from '@/components/ui/icon'
import { formatCountdown, formatUpdatedAt } from '@/modules/shared/autoRefresh.service'
import { useAutoRefresh } from '@/modules/shared/useAutoRefresh.hook'

export type AutoRefreshBarProps = Readonly<{
  queryKey: QueryKey
  isPaused: boolean
}>

export const AUTO_REFRESH_BACKOFF_MESSAGE = 'Atualização automática pausada por alguns minutos'

export function AutoRefreshBar({ isPaused, queryKey }: AutoRefreshBarProps) {
  const { isBackingOff, refreshNow, remainingSeconds, updatedAt } = useAutoRefresh({
    isPaused,
    queryKey,
  })

  const isRefreshing = useIsFetching({ queryKey }) > 0

  return (
    <div className="auto-refresh">
      <span className="auto-refresh__updated">Atualizado às {formatUpdatedAt(updatedAt)}</span>
      <span aria-live="off" className="auto-refresh__countdown">
        {isBackingOff
          ? AUTO_REFRESH_BACKOFF_MESSAGE
          : isPaused
            ? 'Atualização em pausa'
            : `Atualiza em ${formatCountdown(remainingSeconds)}`}
      </span>
      <button
        aria-label="Atualizar agora os dados desta tela"
        className="auto-refresh__button"
        onClick={refreshNow}
        type="button"
      >
        <Icon
          className={isRefreshing ? 'auto-refresh__icon--spinning' : ''}
          name="refresh"
          size="sm"
        />
        Atualizar agora
      </button>
    </div>
  )
}
