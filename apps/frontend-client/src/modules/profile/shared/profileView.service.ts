/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { ProfileCompany, WhatsAppPhoneStatus } from '@/modules/shared/portal.types'

/** Iniciais para quando não há foto: primeira e última palavra, como no painel. */
export function initialsOf(name: string): string {
  const parts = name.split(/\s+/).filter((part) => part.length > 0)
  const first = parts[0]?.charAt(0) ?? 'U'
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : ''
  return `${first}${last}`.toUpperCase()
}

/** CPF e CNPJ numéricos ganham pontuação; qualquer outra forma (CNPJ alfanumérico) segue como veio. */
export function formatTaxId(taxId: string): string {
  if (/^\d{14}$/.test(taxId)) {
    return taxId.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  }
  if (/^\d{11}$/.test(taxId)) {
    return taxId.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  }
  return taxId
}

/** Nome vazio no cadastro do cliente não vira linha em branco: mostra o documento. */
export function companyLabel(company: ProfileCompany): string {
  return company.displayName.trim() === '' ? formatTaxId(company.taxId) : company.displayName
}

export type ChatAuthorizationView = 'authorized' | 'hidden' | 'unauthorized'

/** `null` é "o servidor ainda não sabe": a linha some, em vez de afirmar o que ninguém decidiu. */
export function chatAuthorizationView(authorized: boolean | null): ChatAuthorizationView {
  if (authorized === null) return 'hidden'
  return authorized ? 'authorized' : 'unauthorized'
}

export const WHATSAPP_STATUS_LABEL: Readonly<Record<WhatsAppPhoneStatus, string>> = {
  expired: 'Código vencido',
  none: 'Sem número verificado',
  pending: 'Aguardando o código',
  verified: 'Verificado',
}

/** Só dígitos, com DDI 55 se vier sem; a API valida de novo e é ela quem decide. */
export function toPhoneDigits(value: string): string {
  return value.replace(/\D/g, '')
}

/** `5516999990001` → `(16) 99999-0001`; número fora do formato brasileiro segue como veio. */
export function formatPhone(phone: string): string {
  const digits = toPhoneDigits(phone)
  const national = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(national)
  return match === null ? phone : `(${match[1]}) ${match[2]}-${match[3]}`
}
