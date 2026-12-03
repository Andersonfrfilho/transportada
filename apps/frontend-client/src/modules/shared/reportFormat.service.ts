/* Copyright (c) 2026 Ada Technology. MIT License. */

const MONEY = new Intl.NumberFormat('pt-BR', { currency: 'BRL', style: 'currency' })
const COMPACT_MONEY = new Intl.NumberFormat('pt-BR', {
  currency: 'BRL',
  maximumFractionDigits: 1,
  notation: 'compact',
  style: 'currency',
})

/** Valor decimal em texto (`"1530.40"`) em reais; vazio ou ilegível vira travessão. */
export function formatMoney(value: string, options: { compact?: boolean } = {}): string {
  if (value.trim() === '') return '—'
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '—'

  return (options.compact === true ? COMPACT_MONEY : MONEY).format(amount)
}

/** Horas em texto curto: "45 min", "5 h 20 min", "3 d 4 h". `null` vira "sem dados". */
export function formatDuration(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours) || hours < 0) return 'sem dados'
  const minutes = Math.round(hours * 60)
  if (minutes < 60) return `${minutes} min`
  if (minutes < 24 * 60) {
    const rest = minutes % 60
    return rest === 0
      ? `${Math.floor(minutes / 60)} h`
      : `${Math.floor(minutes / 60)} h ${rest} min`
  }
  const days = Math.floor(minutes / (24 * 60))
  const restHours = Math.round((minutes - days * 24 * 60) / 60)

  return restHours === 0 ? `${days} d` : `${days} d ${restHours} h`
}

/** Data e hora curtas no fuso do navegador, 24 h: "04/12 14:30". */
export function formatShortDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', hour12: false, minute: '2-digit' })}`
}
