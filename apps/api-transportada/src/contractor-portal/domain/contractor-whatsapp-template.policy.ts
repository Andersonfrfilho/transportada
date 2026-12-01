/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T6 (D10): toda resposta do bot à contratante sai de um **modelo versionado** do módulo de notificação
 * (`notification.templates`, canal `whatsapp`, `pt-BR`), nunca de texto montado em código nem de `UPDATE`. Os textos
 * padrão moram em `contractor-portal/contractor-whatsapp-templates/<arquivo>.txt` e são publicados pelo mesmo script
 * dos modelos de ocorrência (`scripts/occurrence-mail-templates-publish.ts`), chave `entregas.<arquivo>`, versão nova
 * por publicação. O escritório pode editar o texto em Notificações; a lista de variáveis é fechada.
 *
 * Sem versão ativa da chave o bot **não responde** e a mensagem segue para a caixa do escritório, como antes da spec:
 * publicar os modelos é também o interruptor que liga o bot da contratante numa instalação.
 */
import {
  extractTemplatePlaceholders,
  interpolateTemplate,
} from '@adatechnology/notification-contracts'

import { HTML_BODY_REGEX } from '../../occurrence-conversation/domain/occurrence-contractor-mail.constant.js'

export const CONTRACTOR_WHATSAPP_TEMPLATE_KEY_PREFIX = 'entregas.'

export const CONTRACTOR_WHATSAPP_TEMPLATE_KEY = {
  help: 'entregas.bot-ajuda',
  note: 'entregas.bot-nota',
  noteNotFound: 'entregas.bot-nota-nao-encontrada',
  today: 'entregas.bot-hoje',
  todayEmpty: 'entregas.bot-hoje-vazio',
} as const

export type ContractorWhatsAppTemplateKey =
  (typeof CONTRACTOR_WHATSAPP_TEMPLATE_KEY)[keyof typeof CONTRACTOR_WHATSAPP_TEMPLATE_KEY]

/**
 * As variáveis de cada modelo. Lista fechada e mínima: número da nota, situação, previsão, entrega e o endereço do
 * portal. Nada de CNPJ, nome de cliente, endereço, motorista, placa ou valor (ADR-0050 §4).
 */
export const CONTRACTOR_WHATSAPP_TEMPLATE_VARIABLES: Readonly<
  Record<ContractorWhatsAppTemplateKey, readonly string[]>
> = {
  'entregas.bot-ajuda': ['linkPortal'],
  'entregas.bot-hoje': ['quantidade', 'lista', 'restantes', 'linkPortal'],
  'entregas.bot-hoje-vazio': ['linkPortal'],
  'entregas.bot-nota': ['numeroNota', 'situacao', 'previsao', 'entregueEm', 'linkPortal'],
  'entregas.bot-nota-nao-encontrada': ['numeroNota', 'linkPortal'],
}

export type ContractorWhatsAppTemplateProblem =
  | { readonly code: 'empty_body' }
  | { readonly code: 'html_not_allowed' }
  | { readonly code: 'malformed_placeholder' }
  | { readonly code: 'unknown_key' }
  | { readonly code: 'unknown_variables'; readonly variables: readonly string[] }

/** Uma `{{` que o renderizador não casa: o texto sairia com o marcador cru. */
const MALFORMED_PLACEHOLDER_REGEX = /\{\{(?!\s*[A-Za-z0-9_]+\s*\}\})/u
const PLACEHOLDER_REGEX = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/gu

export function isContractorWhatsAppTemplateKey(key: string): key is ContractorWhatsAppTemplateKey {
  return Object.hasOwn(CONTRACTOR_WHATSAPP_TEMPLATE_VARIABLES, key)
}

/** A régua do publicador: texto não vazio, sem HTML, marcadores bem formados e só as variáveis daquela chave. */
export function assessContractorWhatsAppTemplate(input: {
  readonly body: string
  readonly key: string
}): readonly ContractorWhatsAppTemplateProblem[] {
  if (!isContractorWhatsAppTemplateKey(input.key)) return [{ code: 'unknown_key' }]
  const allowed = new Set(CONTRACTOR_WHATSAPP_TEMPLATE_VARIABLES[input.key])
  const unknown = [
    ...new Set(extractTemplatePlaceholders(input.body).filter((name) => !allowed.has(name))),
  ]
  return [
    ...(input.body.trim() === '' ? [{ code: 'empty_body' } as const] : []),
    ...(HTML_BODY_REGEX.test(input.body) ? [{ code: 'html_not_allowed' } as const] : []),
    ...(MALFORMED_PLACEHOLDER_REGEX.test(input.body)
      ? [{ code: 'malformed_placeholder' } as const]
      : []),
    ...(unknown.length > 0 ? [{ code: 'unknown_variables', variables: unknown } as const] : []),
  ]
}

/**
 * Renderiza o modelo. A linha cujas variáveis saíram **todas** vazias some inteira ("🕒 Previsão:" sem previsão, o
 * link sem portal configurado), para a mensagem nunca mostrar rótulo sem valor. Variável fora da lista sai vazia.
 */
export function renderContractorWhatsAppTemplate(
  body: string,
  values: Readonly<Record<string, string>>,
): string {
  const lines = body.split('\n').filter((line) => {
    const names = [...line.matchAll(PLACEHOLDER_REGEX)].map((match) => match[1] ?? '')
    if (names.length === 0) return true
    return names.some((name) => (Object.hasOwn(values, name) ? (values[name] ?? '') : '') !== '')
  })
  return interpolateTemplate(lines.join('\n'), values)
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}
