/* Copyright (c) 2026 Ada Technology. MIT License. */

/** Motivos da lista fechada do motorista (spec 057), com o mesmo texto do app dele. */
const RETURN_REASON_LABELS: Readonly<Record<string, string>> = {
  address_not_found: 'Endereço não encontrado',
  damaged_goods: 'Avaria',
  establishment_closed: 'Estabelecimento fechado',
  recipient_absent: 'Destinatário ausente',
  recipient_refused: 'Recusa do destinatário',
}

/** Código da lista fechada vira texto em português; o texto livre do escritório passa como veio. */
export function returnReasonLabel(reason: string): string {
  return RETURN_REASON_LABELS[reason.trim()] ?? reason
}
