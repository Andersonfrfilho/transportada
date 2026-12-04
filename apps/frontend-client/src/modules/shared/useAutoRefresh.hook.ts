/* Copyright (c) 2026 Ada Technology. MIT License. */
import { type QueryKey, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  advanceCountdown,
  AUTO_REFRESH_INTERVAL_SECONDS,
  isRateLimitError,
  nextBackoffSeconds,
  resolveIntervalSeconds,
  shouldRefreshOnReturn,
} from '@/modules/shared/autoRefresh.service'

export type UseAutoRefreshInput = Readonly<{
  queryKey: QueryKey
  isPaused: boolean
  intervalSeconds?: number
}>

export type UseAutoRefreshResult = Readonly<{
  remainingSeconds: number
  updatedAt: Date
  isBackingOff: boolean
  isTabHidden: boolean
  refreshNow: () => void
}>

/** Só invalida as consultas da tela: sem recarregar a página, o filtro, a rolagem e a linha aberta ficam. */
export function useAutoRefresh({
  intervalSeconds = AUTO_REFRESH_INTERVAL_SECONDS,
  isPaused,
  queryKey,
}: UseAutoRefreshInput): UseAutoRefreshResult {
  const queryClient = useQueryClient()
  const baseSeconds = resolveIntervalSeconds(intervalSeconds)
  const [currentSeconds, setCurrentSeconds] = useState(baseSeconds)
  const [remainingSeconds, setRemainingSeconds] = useState(baseSeconds)
  const [updatedAt, setUpdatedAt] = useState(() => new Date())
  const [isTabHidden, setIsTabHidden] = useState(document.visibilityState === 'hidden')
  const deadlineRef = useRef(Date.now() + baseSeconds * 1000)
  const remainingRef = useRef(baseSeconds)
  const isRefreshingRef = useRef(false)
  const currentSecondsRef = useRef(currentSeconds)
  currentSecondsRef.current = currentSeconds

  const refreshNow = useCallback(() => {
    if (isRefreshingRef.current) return
    isRefreshingRef.current = true
    void queryClient.invalidateQueries({ queryKey }).then(() => {
      const isRateLimited = queryClient
        .getQueryCache()
        .findAll({ queryKey })
        .some((query) => isRateLimitError(query.state.error))
      const nextSeconds = isRateLimited
        ? nextBackoffSeconds(currentSecondsRef.current)
        : baseSeconds
      isRefreshingRef.current = false
      remainingRef.current = nextSeconds
      setCurrentSeconds(nextSeconds)
      setRemainingSeconds(nextSeconds)
      deadlineRef.current = Date.now() + nextSeconds * 1000
      if (!isRateLimited) setUpdatedAt(new Date())
    })
  }, [baseSeconds, queryClient, queryKey])

  useEffect(() => {
    function handleVisibilityChange() {
      const hidden = document.visibilityState === 'hidden'
      setIsTabHidden(hidden)
      if (hidden) return
      if (shouldRefreshOnReturn({ deadlineMs: deadlineRef.current, nowMs: Date.now() }))
        refreshNow()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [refreshNow])

  useEffect(() => {
    if (isTabHidden) return undefined
    const timer = setInterval(() => {
      const step = advanceCountdown({ isPaused, remainingSeconds: remainingRef.current })
      remainingRef.current = step.remainingSeconds
      deadlineRef.current = Date.now() + step.remainingSeconds * 1000
      setRemainingSeconds(step.remainingSeconds)
      if (step.shouldRefresh) refreshNow()
    }, 1000)
    return () => clearInterval(timer)
  }, [isPaused, isTabHidden, refreshNow])

  return {
    isBackingOff: currentSeconds > baseSeconds,
    isTabHidden,
    refreshNow,
    remainingSeconds,
    updatedAt,
  }
}
