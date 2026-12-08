/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Contatos de atendimento da transportada para o cabeçalho do PDF: até três telefones e um e-mail, na ordem cadastrada.
 */
const MAX_PHONES = 3

export type LetterheadContact = {
  readonly isWhatsapp: boolean
  readonly kind: string
  readonly label: string
  readonly value: string
}

/** "16999990000" vira "(16) 99999-0000"; DDI 55 é tirado; o que não é telefone brasileiro segue como veio. */
export function formatProofPhone(digits: string): string {
  const national = /^55[0-9]{10,11}$/u.test(digits) ? digits.slice(2) : digits
  const match = /^([0-9]{2})([0-9]{4,5})([0-9]{4})$/u.exec(national)
  return match === null ? digits : `(${match[1]}) ${match[2]}-${match[3]}`
}

export function buildContactLine(contacts: readonly LetterheadContact[]): string | undefined {
  const phones = contacts
    .filter((contact) => contact.kind === 'phone')
    .slice(0, MAX_PHONES)
    .map((contact) => {
      const label = contact.label.trim()
      const number = formatProofPhone(contact.value)
      const text = label === '' ? number : `${label} ${number}`
      return contact.isWhatsapp ? `${text} (WhatsApp)` : text
    })
  const email = contacts.find((contact) => contact.kind === 'email')?.value
  const parts = email === undefined ? phones : [...phones, email]
  return parts.length === 0 ? undefined : parts.join(' · ')
}
