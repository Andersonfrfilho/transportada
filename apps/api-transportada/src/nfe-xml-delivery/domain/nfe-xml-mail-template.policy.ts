/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T3: quando o modelo `nfe.xml-cliente` serve, e a renderização dele. Mesma régua da 272/325 (HTML seguro,
 * área de mensagem, assunto, variáveis da lista fechada). Pura; devolve todos os problemas de uma vez. O layout é do
 * modelo (ADR-0110): aqui só nascem os valores, escapados na saída.
 */
import {
  htmlToPlainText,
  interpolateEmailHtml,
  extractTemplatePlaceholders,
} from '@adatechnology/notification-contracts'

import { HTML_BODY_REGEX } from '../../occurrence-conversation/domain/occurrence-contractor-mail.constant.js'
import {
  findMessageArea,
  findUnsafeHtmlRules,
} from '../../occurrence-conversation/domain/occurrence-mail-html-safety.policy.js'
import {
  NFE_XML_CLIENT_SYSTEM_HTML_VARIABLES,
  NFE_XML_CLIENT_TEMPLATE_KEY,
  NFE_XML_CLIENT_TEMPLATE_VARIABLES,
} from './nfe-xml-mail-template.constant.js'

export type NfeXmlTemplateProblem =
  | { readonly code: 'empty_subject' }
  | { readonly code: 'missing_message_area' }
  | { readonly code: 'malformed_placeholder' }
  | { readonly code: 'unknown_key' }
  | { readonly code: 'unknown_variables'; readonly variables: readonly string[] }
  | { readonly code: 'unsafe_html' }

const MALFORMED_PLACEHOLDER_REGEX = /\{\{(?!\s*[A-Za-z0-9_]+\s*\}\})/u
const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/gu
const WHITESPACE_RUN = /\s+/gu
const SUBJECT_MAX_LENGTH = 200
const ALLOWED = new Set(NFE_XML_CLIENT_TEMPLATE_VARIABLES.map((variable) => variable.name))

/** O e-mail (HTML) de `nfe.xml-cliente`. */
export function assessNfeXmlClientMailTemplate(input: {
  readonly key: string
  readonly template: { readonly body: string; readonly subject: string }
}): readonly NfeXmlTemplateProblem[] {
  if (input.key !== NFE_XML_CLIENT_TEMPLATE_KEY) return [{ code: 'unknown_key' }]
  const { template } = input
  const texts = [template.subject, template.body]
  const isHtml = HTML_BODY_REGEX.test(template.body)
  const unknownVariables = [
    ...new Set(
      texts.flatMap((text) => extractTemplatePlaceholders(text)).filter((n) => !ALLOWED.has(n)),
    ),
  ]
  const unsafe = isHtml && findUnsafeHtmlRules(template.body).length > 0
  return [
    ...(isHtml && findMessageArea(template.body) !== undefined
      ? []
      : [{ code: 'missing_message_area' } as const]),
    ...(unsafe ? [{ code: 'unsafe_html' } as const] : []),
    ...(template.subject.trim() === '' ? [{ code: 'empty_subject' } as const] : []),
    ...(unknownVariables.length > 0
      ? [{ code: 'unknown_variables', variables: unknownVariables } as const]
      : []),
    ...(texts.some((text) => MALFORMED_PLACEHOLDER_REGEX.test(text))
      ? [{ code: 'malformed_placeholder' } as const]
      : []),
  ]
}

export type NfeXmlClientMailFacts = {
  readonly accessKey: string
  readonly deliveredOn: string
  readonly driverName: string
  readonly issuerName: string
  readonly number: string
  readonly officeContact: string
  readonly companyDisplayName: string
  /** Decimal em texto, "8420.00". */
  readonly totalValue: string
}

/** `'2026-12-01'` → `'01/12/2026'`. */
export function formatNfeXmlDateBr(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

/** `'8420.5'` → `'R$ 8.420,50'`. Dinheiro em texto, nunca float. */
export function formatNfeXmlBrl(amount: string): string {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/u.exec(amount)
  if (match === null) throw new Error(`valor inválido: ${amount}`)
  const whole = (match[1] ?? '0').replace(/\B(?=(\d{3})+(?!\d))/gu, '.')
  return `R$ ${whole},${(match[2] ?? '').padEnd(2, '0')}`
}

/** Os valores de texto do modelo; só estas chaves existem (a régua fecha a lista). */
export function buildNfeXmlClientValues(
  facts: NfeXmlClientMailFacts,
): Readonly<Record<string, string>> {
  return {
    chaveAcesso: facts.accessKey,
    contatoEscritorio: facts.officeContact,
    data: formatNfeXmlDateBr(facts.deliveredOn),
    emitente: facts.issuerName,
    motorista: facts.driverName,
    nota: facts.number,
    transportadora: facts.companyDisplayName,
    valor: formatNfeXmlBrl(facts.totalValue),
  }
}

export type RenderedNfeXmlMail = {
  readonly html: string
  readonly subject: string
  readonly text: string
}

/** Valor escapado no HTML; variável fora da lista sai vazia (não bloqueia o envio). */
export function renderNfeXmlClientMail(input: {
  readonly template: { readonly body: string; readonly subject: string }
  readonly values: Readonly<Record<string, string>>
}): RenderedNfeXmlMail {
  const html = interpolateEmailHtml({
    systemHtml: {},
    systemHtmlNames: NFE_XML_CLIENT_SYSTEM_HTML_VARIABLES,
    template: input.template.body,
    values: input.values,
  })
  const subject = input.template.subject
    .replace(PLACEHOLDER_REGEX, (_match, name: string) =>
      Object.hasOwn(input.values, name) ? (input.values[name] ?? '') : '',
    )
    .replace(WHITESPACE_RUN, ' ')
    .trim()
    .slice(0, SUBJECT_MAX_LENGTH)
  return { html, subject, text: htmlToPlainText(html) }
}
