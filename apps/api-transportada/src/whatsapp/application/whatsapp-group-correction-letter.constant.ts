/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import {
  formatOptions,
  formatReplyHint,
} from '../../whatsapp-commands/domain/whatsapp-message-format.policy.js'

export const GROUP_CORRECTION_LETTER_STEP = { choose: 'choose' } as const

export const GROUP_CORRECTION_LETTER_STEP_PREFIX = 'cce.'

export const GROUP_CORRECTION_LETTER_MENU_ACTION = 'Carta de correção'

/** Spec 349 "casos extremos": o pedido sem resposta em 10 minutos não envia nada. */
export const GROUP_CORRECTION_LETTER_EXPIRY_MS = 10 * 60 * 1000

const PDF_MIME_TYPE = 'application/pdf'
const XML_MIME_TYPE = 'application/xml'

export const GROUP_CORRECTION_LETTER_MIME_TYPE = { pdf: PDF_MIME_TYPE, xml: XML_MIME_TYPE } as const

type ListedDocument = {
  readonly documentNumber: string
  readonly sequence: number
  readonly series: string
}

const label = (document: ListedDocument) => `${document.documentNumber}/${document.series}`

export const GROUP_CORRECTION_LETTER_TEXT = {
  askDocument: (documents: readonly ListedDocument[], hiddenCount: number) =>
    [
      '📝 *De qual nota é a carta de correção?*',
      formatOptions(
        documents.map((document) => ({
          action: `NF \`${label(document)}\` — carta nº ${String(document.sequence)}`,
          icon: '🧾',
        })),
      ),
      ...(hiddenCount > 0
        ? ['', formatReplyHint(`Tem mais ${String(hiddenCount)}: escreva o número da nota.`)]
        : []),
      '',
      formatReplyHint('Responda com o número.'),
    ].join('\n'),
  caption: (document: ListedDocument) =>
    `Carta de correção da NF ${label(document)} (carta nº ${String(document.sequence)})`,
  expired: [
    '⌛ *O pedido da carta de correção expirou.* Nada foi enviado.',
    formatReplyHint('Para pedir de novo, escolha *Carta de correção* no menu.'),
  ].join('\n'),
  failed: (documentNumber: string) =>
    [
      `⚠️ *Não consegui enviar a carta de correção da NF \`${documentNumber}\` agora.*`,
      'Tente daqui a pouco, pelo aplicativo, ou fale com o escritório.',
    ].join('\n'),
  noLetters: '🔎 *Nenhuma nota desta viagem tem carta de correção.*',
  notReadable: (documentNumber: string) =>
    `⚠️ *Não consegui montar a carta de correção da NF \`${documentNumber}\`.* Avise o escritório.`,
  notUnderstoodReason: 'Responda com o número da opção:',
} as const

/** "carta de correção", "cce", "carta de correcao da nota 123": o nome da opção do menu. */
export const GROUP_CORRECTION_LETTER_PATTERN = /\b(cce|carta de correcao)\b/u
