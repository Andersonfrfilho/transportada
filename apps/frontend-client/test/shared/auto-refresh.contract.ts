/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  advanceCountdown,
  AUTO_REFRESH_INTERVAL_SECONDS,
  AUTO_REFRESH_MAX_BACKOFF_SECONDS,
  AUTO_REFRESH_MIN_INTERVAL_SECONDS,
  formatCountdown,
  formatUpdatedAt,
  isRateLimitError,
  nextBackoffSeconds,
  resolveIntervalSeconds,
  shouldRefreshOnReturn,
} from '@/modules/shared/autoRefresh.service'
import { PortalRequestError } from '@/modules/shared/portalClient.service'

const APPLICATION_ROOT = new URL('../..', import.meta.url)

function readApplicationFile(filePath: string): Promise<string> {
  return Bun.file(new URL(filePath, APPLICATION_ROOT)).text()
}

describe('atualização automática do Resumo e das Entregas', () => {
  test('o padrão é 60 s e nunca desce de 30 s', () => {
    expect(AUTO_REFRESH_INTERVAL_SECONDS).toBe(60)
    expect(resolveIntervalSeconds(5)).toBe(AUTO_REFRESH_MIN_INTERVAL_SECONDS)
    expect(resolveIntervalSeconds(90)).toBe(90)
  })

  test('a contagem regressiva anda um segundo e pede a atualização ao zerar', () => {
    expect(advanceCountdown({ isPaused: false, remainingSeconds: 45 })).toEqual({
      remainingSeconds: 44,
      shouldRefresh: false,
    })
    expect(advanceCountdown({ isPaused: false, remainingSeconds: 1 })).toEqual({
      remainingSeconds: 0,
      shouldRefresh: true,
    })
    expect(formatCountdown(45)).toBe('0:45')
    expect(formatCountdown(125)).toBe('2:05')
  })

  test('pausado (detalhe aberto ou digitando) a contagem não anda nem atualiza', () => {
    expect(advanceCountdown({ isPaused: true, remainingSeconds: 1 })).toEqual({
      remainingSeconds: 1,
      shouldRefresh: false,
    })
  })

  test('aba escondida pausa e, ao voltar, atualiza só se o prazo passou', () => {
    expect(shouldRefreshOnReturn({ deadlineMs: 1000, nowMs: 999 })).toBe(false)
    expect(shouldRefreshOnReturn({ deadlineMs: 1000, nowMs: 1000 })).toBe(true)
  })

  test('429 dobra o intervalo até o teto e só 429 conta', () => {
    expect(isRateLimitError(new PortalRequestError('RATE_LIMITED', 429))).toBe(true)
    expect(isRateLimitError(new PortalRequestError('X', 500))).toBe(false)
    expect(isRateLimitError(new Error('x'))).toBe(false)
    expect(nextBackoffSeconds(60)).toBe(120)
    expect(nextBackoffSeconds(AUTO_REFRESH_MAX_BACKOFF_SECONDS)).toBe(
      AUTO_REFRESH_MAX_BACKOFF_SECONDS,
    )
  })

  test('hora de atualização em 24 h', () => {
    expect(formatUpdatedAt(new Date(2026, 11, 3, 15, 7))).toBe('15:07')
  })

  test('a tela usa o componente: contagem sem aria-live, botão rotulado, só as consultas da tela', async () => {
    const component = await readApplicationFile('src/modules/shared/AutoRefreshBar.component.tsx')
    expect(component).toContain('aria-live="off"')
    expect(component).toContain('aria-label="Atualizar agora')
    expect(component).toContain('Atualização automática pausada por alguns minutos')
    const hook = await readApplicationFile('src/modules/shared/useAutoRefresh.hook.ts')
    expect(hook).toContain('invalidateQueries({ queryKey })')
    expect(hook).toContain("'visibilitychange'")
    expect(hook).not.toContain('location.reload')
    for (const page of ['reports/Summary.page.tsx', 'deliveries/DeliveryList.page.tsx']) {
      const source = await readApplicationFile(`src/modules/${page}`)
      expect(source).toContain('<AutoRefreshBar')
    }
    const list = await readApplicationFile('src/modules/deliveries/DeliveryList.page.tsx')
    expect(list).toContain('isPaused={openKey !== null')
  })

  test('a barra ocupa a linha do cabeçalho até a borda direita e o formulário de agendar tem folga (spec 354 T6.15)', async () => {
    const styles = await readApplicationFile('src/styles/index.css')
    const actions = styles.slice(styles.indexOf('.page-head__actions {'))
    expect(actions.slice(0, 260)).toContain('flex: 1 1 auto;')
    expect(actions.slice(0, 260)).toContain('justify-content: flex-end;')
    expect(styles).toContain('.schedule-form__actions {')
    const form = await readApplicationFile('src/modules/deliveries/ScheduleForm.component.tsx')
    expect(form).toContain('className="schedule-form"')
    expect(form).toContain('className="schedule-form__actions"')
  })
})
