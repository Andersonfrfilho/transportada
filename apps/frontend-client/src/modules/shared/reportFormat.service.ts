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
  // Arredonda em horas inteiras antes de separar os dias: 47 h 40 min é "2 d", nunca "1 d 24 h".
  const totalHours = Math.round(minutes / 60)
  const days = Math.floor(totalHours / 24)
  const restHours = totalHours % 24

  return restHours === 0 ? `${days} d` : `${days} d ${restHours} h`
}

/** Data e hora curtas no fuso do navegador, 24 h: "04/12 14:30". */
export function formatShortDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', hour12: false, minute: '2-digit' })}`
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  quot: '"',
}

/** Nome vindo da NF-e com entidade de XML ("VICENTE &amp; REGATIERI") volta ao texto de verdade. */
export function cleanName(value: string): string {
  return value.replace(/&(#\d+|#x[\da-f]+|[a-z]+);/giu, (whole, entity: string) => {
    if (entity.startsWith('#')) {
      const code = entity.toLowerCase().startsWith('#x')
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : whole
    }

    return NAMED_ENTITIES[entity.toLowerCase()] ?? whole
  })
}
