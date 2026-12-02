/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

/** Período padrão do portal quando o cliente não pede um: os últimos 30 dias até agora. */
export const CONTRACTOR_DEFAULT_PERIOD_DAYS = 30
/** Teto do intervalo pedido: o portal não carrega o histórico inteiro de uma vez. */
export const CONTRACTOR_MAX_PERIOD_DAYS = 366

const DAY_MS = 24 * 60 * 60 * 1000
/** O dia do contratante é o de Brasília (sem horário de verão desde 2019). */
const BRASILIA_OFFSET = '-03:00'
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u

/** `from` inclusivo, `until` exclusivo — o mesmo recorte para a lista e para o resumo. */
export type ContractorDeliveryPeriod = {
  readonly from: Date
  readonly until: Date
}

const periodSchema = z
  .object({
    from: z.string().regex(DATE_PATTERN).optional(),
    to: z.string().regex(DATE_PATTERN).optional(),
  })
  .strict()

function startOfDay(date: string): Date | undefined {
  const parsed = new Date(`${date}T00:00:00.000${BRASILIA_OFFSET}`)
  if (Number.isNaN(parsed.getTime())) return undefined
  // Rejeita datas que não existem (30/02): o JS as empurra para o mês seguinte.
  return formatDay(parsed) === date ? parsed : undefined
}

function formatDay(instant: Date): string {
  return new Date(instant.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/**
 * `null` quando o pedido é inválido: data inexistente, `to` antes de `from`, só um dos dois lados
 * fora do padrão ou intervalo acima do teto. Sem `from` e `to`, vale o padrão.
 */
export function resolveContractorDeliveryPeriod(
  query: { readonly from?: string | undefined; readonly to?: string | undefined },
  now: Date,
): ContractorDeliveryPeriod | null {
  const parsed = periodSchema.safeParse(query)
  if (!parsed.success) return null
  const { from, to } = parsed.data

  if (from === undefined && to === undefined) {
    return { from: new Date(now.getTime() - CONTRACTOR_DEFAULT_PERIOD_DAYS * DAY_MS), until: now }
  }

  const start = from === undefined ? undefined : startOfDay(from)
  const lastDay = to === undefined ? undefined : startOfDay(to)
  if ((from !== undefined && start === undefined) || (to !== undefined && lastDay === undefined)) {
    return null
  }

  const until = lastDay === undefined ? now : new Date(lastDay.getTime() + DAY_MS)
  const resolvedFrom = start ?? new Date(until.getTime() - CONTRACTOR_DEFAULT_PERIOD_DAYS * DAY_MS)
  if (resolvedFrom.getTime() >= until.getTime()) return null
  if (until.getTime() - resolvedFrom.getTime() > CONTRACTOR_MAX_PERIOD_DAYS * DAY_MS) return null

  return { from: resolvedFrom, until }
}
