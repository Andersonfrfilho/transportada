/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 D5: o número que o portal oferece para a contratante falar com a transportadora é o
 * primeiro telefone que o escritório marcou como WhatsApp nos contatos da empresa (Configurações da
 * empresa → Contatos). Sem marca, o portal não mostra o botão.
 */
export type SupportContactCandidate = {
  readonly isWhatsapp: boolean
  readonly kind: string
  readonly value: string
}

const BRAZIL_DDI = '55'
const NATIONAL_LENGTHS: ReadonlySet<number> = new Set([10, 11])
const INTERNATIONAL_LENGTHS: ReadonlySet<number> = new Set([12, 13])

/** Devolve só dígitos com DDI (`wa.me` exige), ou `null` quando não há número utilizável. */
export function resolveSupportWhatsapp(
  contacts: readonly SupportContactCandidate[],
): string | null {
  for (const contact of contacts) {
    if (contact.kind !== 'phone' || !contact.isWhatsapp) continue
    const digits = contact.value.replace(/\D/gu, '')
    if (NATIONAL_LENGTHS.has(digits.length)) return `${BRAZIL_DDI}${digits}`
    if (INTERNATIONAL_LENGTHS.has(digits.length)) return digits
  }

  return null
}
