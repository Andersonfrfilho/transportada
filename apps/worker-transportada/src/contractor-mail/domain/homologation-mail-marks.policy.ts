/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Fora de produção todo e-mail da contratante se anuncia: "[Teste]" no assunto e no nome do remetente e a faixa no
 * corpo. Quem decide é `APP_ENV` (o worker liga a marca); em produção esta política nem é chamada.
 */
import { sanitizeSenderDisplayName } from './sender-display-name.policy.js'

export const HOMOLOGATION_SUBJECT_PREFIX = '[Teste]'
export const HOMOLOGATION_BANNER_TEXT = '🚧 Ambiente de homologação — dados de teste'

const BANNER_HTML = `<div style="background:#fff3cd;color:#664d03;border:1px solid #ffe69c;padding:8px 12px;margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:13px;text-align:center">${HOMOLOGATION_BANNER_TEXT}</div>`
const BODY_OPEN_TAG_REGEX = /<body\b[^>]*>/iu

export type HomologationMailParts = {
  readonly html: string | null
  /** Nome do remetente; `undefined` quando o e-mail não leva nome de exibição. */
  readonly senderName: string | undefined
  readonly subject: string
  readonly text: string
}

export function markHomologationMail(parts: HomologationMailParts): HomologationMailParts {
  return {
    html: parts.html === null ? null : insertBanner(parts.html),
    senderName: sanitizeSenderDisplayName(
      `${HOMOLOGATION_SUBJECT_PREFIX} ${parts.senderName ?? ''}`,
    ),
    subject: `${HOMOLOGATION_SUBJECT_PREFIX} ${parts.subject}`,
    text: `${HOMOLOGATION_BANNER_TEXT}\n\n${parts.text}`,
  }
}

function insertBanner(html: string): string {
  const bodyOpen = BODY_OPEN_TAG_REGEX.exec(html)
  if (bodyOpen === null) return `${BANNER_HTML}${html}`
  const end = bodyOpen.index + bodyOpen[0].length
  return `${html.slice(0, end)}${BANNER_HTML}${html.slice(end)}`
}
