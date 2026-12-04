/* Copyright (c) 2026 Ada Technology. MIT License. */
import { PortalRequestError } from '@/modules/shared/portalClient.service'

export const AUTO_REFRESH_INTERVAL_SECONDS = 60
/** Abaixo disto a atualização automática vira carga na API sem ganho para quem olha a tela. */
export const AUTO_REFRESH_MIN_INTERVAL_SECONDS = 30
export const AUTO_REFRESH_MAX_BACKOFF_SECONDS = 480
const RATE_LIMITED_STATUS = 429

export function resolveIntervalSeconds(requestedSeconds: number): number {
  return Math.max(AUTO_REFRESH_MIN_INTERVAL_SECONDS, Math.floor(requestedSeconds))
}

export function nextBackoffSeconds(currentSeconds: number): number {
  return Math.min(currentSeconds * 2, AUTO_REFRESH_MAX_BACKOFF_SECONDS)
}

export function isRateLimitError(error: unknown): boolean {
  return error instanceof PortalRequestError && error.status === RATE_LIMITED_STATUS
}

export type CountdownStep = Readonly<{ remainingSeconds: number; shouldRefresh: boolean }>

/** Um segundo de relógio: pausado não anda; ao zerar pede a atualização. */
export function advanceCountdown(input: {
  readonly remainingSeconds: number
  readonly isPaused: boolean
}): CountdownStep {
  if (input.isPaused) return { remainingSeconds: input.remainingSeconds, shouldRefresh: false }
  const remainingSeconds = Math.max(0, input.remainingSeconds - 1)
  return { remainingSeconds, shouldRefresh: remainingSeconds === 0 }
}

/** Aba escondida pausa; ao voltar, atualiza na hora se o prazo já passou. */
export function shouldRefreshOnReturn(input: {
  readonly deadlineMs: number
  readonly nowMs: number
}): boolean {
  return input.nowMs >= input.deadlineMs
}

export function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function formatUpdatedAt(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}
