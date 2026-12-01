/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2: a cola entre o envio e o modelo `nfe.xml-cliente` da T3. A régua, os valores e a renderização são da T3
 * (`nfe-xml-mail-template.policy.ts`); aqui só o que o envio decide: onde o modelo é lido (canal, idioma), quando ele
 * bloqueia o envio, como os fatos da nota viram os fatos do modelo (dinheiro a 2 casas, data e primeiro nome) e o nome
 * do anexo.
 */
import { NFE_XML_CLIENT_TEMPLATE_KEY } from './nfe-xml-mail-template.constant.js'
import {
  assessNfeXmlClientMailTemplate,
  buildNfeXmlClientValues,
  renderNfeXmlClientMail,
  type RenderedNfeXmlMail,
} from './nfe-xml-mail-template.policy.js'

export const NFE_XML_MAIL_TEMPLATE_KEY = NFE_XML_CLIENT_TEMPLATE_KEY
export const NFE_XML_MAIL_TEMPLATE_CHANNEL = 'email'
export const NFE_XML_MAIL_TEMPLATE_LOCALE = 'pt-BR'

export type NfeXmlMailTemplate = Readonly<{
  body: string
  key: string
  subject: string
  version: number
}>

/** O que a nota e o pedido sabem; vira `NfeXmlClientMailFacts` da T3 em `renderNfeXmlMailFor`. */
export type NfeXmlMailFacts = Readonly<{
  accessKey: string
  carrierName: string
  driverName: string
  emitterName: string
  number: string
  officeContact: string
  sentAt: Date
  /** `numeric(19,4)` como texto, ex.: `'8420.0000'`. */
  totalValue: string
}>

/**
 * Bloqueiam o envio os problemas que estragam o e-mail (sem área de mensagem, HTML inseguro, sem assunto, chave errada);
 * variável fora da lista só sai vazia (mesma tolerância da renderização da T3).
 */
const BLOCKING_PROBLEMS = new Set([
  'empty_subject',
  'missing_message_area',
  'unknown_key',
  'unsafe_html',
])

export function isNfeXmlMailTemplateUsable(template: NfeXmlMailTemplate | undefined): boolean {
  if (template === undefined) return false
  return assessNfeXmlClientMailTemplate({ key: template.key, template }).every(
    (problem) => !BLOCKING_PROBLEMS.has(problem.code),
  )
}

/**
 * `'8420.5050'` → `'8420.51'`: o valor da nota (4 casas no banco) a 2 casas, meio para cima, em `bigint` (nunca
 * float). Fora da forma decimal positiva, `null` (o modelo recebe o valor vazio, o envio não cai).
 */
export function roundNfeXmlAmountToCents(amount: string): null | string {
  const match = /^(\d+)(?:\.(\d+))?$/u.exec(amount.trim())
  if (match === null) return null
  const [, whole = '0', fraction = ''] = match
  const cents = (BigInt(`${whole}${fraction.padEnd(3, '0').slice(0, 3)}`) + 5n) / 10n
  return `${(cents / 100n).toString()}.${(cents % 100n).toString().padStart(2, '0')}`
}

const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
})

/** `{{motorista}}` é o primeiro nome (T3): o cliente não precisa do nome inteiro de quem entregou. */
function firstName(name: string): string {
  return name.trim().split(/\s+/u)[0] ?? ''
}

export function renderNfeXmlMailFor(input: {
  readonly facts: NfeXmlMailFacts
  readonly template: Pick<NfeXmlMailTemplate, 'body' | 'subject'>
}): RenderedNfeXmlMail {
  const { facts } = input
  const amount = roundNfeXmlAmountToCents(facts.totalValue)
  const values = buildNfeXmlClientValues({
    accessKey: facts.accessKey,
    companyDisplayName: facts.carrierName,
    deliveredOn: DAY_FORMAT.format(facts.sentAt),
    driverName: firstName(facts.driverName),
    issuerName: facts.emitterName,
    number: facts.number,
    officeContact: facts.officeContact,
    totalValue: amount ?? '0',
  })
  const rendered = renderNfeXmlClientMail({
    template: input.template,
    values: amount === null ? { ...values, valor: '' } : values,
  })
  return { ...rendered, text: rendered.text.trim() }
}

/** O nome do anexo: `NFe<chave>.xml`, sem reescrever o conteúdo (D3). */
export function nfeXmlAttachmentFileName(accessKey: string): string {
  return `NFe${accessKey}.xml`
}
