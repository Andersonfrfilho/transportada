/* Copyright (c) 2026 Ada Technology. MIT License. */

const WHATSAPP_BASE = 'https://wa.me/'

/**
 * Spec 348 D5: o texto leva **só o número da nota** (e a série). Nunca chave de acesso, CNPJ,
 * destinatário ou endereço: o texto sai do portal para o WhatsApp da pessoa e fica no histórico dela.
 */
export function buildSupportWhatsappText(input: {
  readonly number: string
  readonly series: string
}): string {
  const note = input.series === '' ? input.number : `${input.number}/${input.series}`

  return `Olá, sobre a nota ${note}.`
}

/** `null` sem número configurado: o chamador não desenha o botão. */
export function buildSupportWhatsappLink(input: {
  readonly number: string
  readonly series: string
  readonly whatsapp: string | null
}): string | null {
  if (input.whatsapp === null || input.whatsapp === '') return null

  return `${WHATSAPP_BASE}${input.whatsapp}?text=${encodeURIComponent(buildSupportWhatsappText(input))}`
}
