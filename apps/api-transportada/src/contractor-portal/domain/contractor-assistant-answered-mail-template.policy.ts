/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 (decisão do dono, 03/12/2026): o e-mail "pergunta respondida" é um modelo HTML versionado, gravado no módulo
 * de notificação pela chave do aviso. Lista de variáveis fechada e **sem lugar para a pergunta ou a resposta**: quem lê
 * a resposta é quem entra no portal. O endereço entra como texto (o SDK não aceita variável dentro de tag).
 */
import {
  extractTemplatePlaceholders,
  findUnsafeEmailHtml,
} from '@adatechnology/notification-contracts'

import { findMessageArea } from '../../occurrence-conversation/domain/occurrence-mail-html-safety.policy.js'
import { NOTIFICATION_TEMPLATE_KEY } from '../../notification/domain/notification-catalog.constant.js'

export const CONTRACTOR_ASSISTANT_ANSWERED_TEMPLATE_KEY =
  NOTIFICATION_TEMPLATE_KEY.TRIP_CONTRACTOR_ASSISTANT_ANSWERED

export const CONTRACTOR_ASSISTANT_ANSWERED_TEMPLATE_VARIABLES = ['linkMinhasPerguntas'] as const

export type ContractorAssistantAnsweredTemplateProblem =
  | { readonly code: 'empty_subject' }
  | { readonly code: 'malformed_placeholder' }
  | { readonly code: 'missing_message_area' }
  | { readonly code: 'unknown_key' }
  | { readonly code: 'unknown_variables'; readonly variables: readonly string[] }
  | { readonly code: 'unsafe_html' }

const MALFORMED_PLACEHOLDER_REGEX = /\{\{(?!\s*[A-Za-z0-9_]+\s*\}\})/u
const ALLOWED: ReadonlySet<string> = new Set(CONTRACTOR_ASSISTANT_ANSWERED_TEMPLATE_VARIABLES)

export function assessContractorAssistantAnsweredMailTemplate(input: {
  readonly key: string
  readonly template: { readonly body: string; readonly subject: string }
}): readonly ContractorAssistantAnsweredTemplateProblem[] {
  if (input.key !== CONTRACTOR_ASSISTANT_ANSWERED_TEMPLATE_KEY) return [{ code: 'unknown_key' }]
  const { template } = input
  const texts = [template.subject, template.body]
  const unknownVariables = [
    ...new Set(
      texts
        .flatMap((text) => extractTemplatePlaceholders(text))
        .filter((name) => !ALLOWED.has(name)),
    ),
  ]
  return [
    ...(findMessageArea(template.body) === undefined
      ? [{ code: 'missing_message_area' } as const]
      : []),
    ...(findUnsafeEmailHtml(template.body).length > 0 ? [{ code: 'unsafe_html' } as const] : []),
    ...(template.subject.trim() === '' ? [{ code: 'empty_subject' } as const] : []),
    ...(unknownVariables.length > 0
      ? [{ code: 'unknown_variables', variables: unknownVariables } as const]
      : []),
    ...(texts.some((text) => MALFORMED_PLACEHOLDER_REGEX.test(text))
      ? [{ code: 'malformed_placeholder' } as const]
      : []),
  ]
}
