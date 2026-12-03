/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * O renderizador padrão do módulo escapa o corpo inteiro, tags do modelo incluídas. Modelo de e-mail em HTML
 * (ADR-0110) precisa de outro: escapa só os valores, nunca o texto do modelo, e gera o texto puro a partir do HTML.
 * Corpo sem tag, HTML inseguro e qualquer canal que não seja e-mail seguem pelo renderizador padrão.
 */
import {
  findUnsafeEmailHtml,
  htmlToPlainText,
  interpolateEmailHtml,
  renderTemplate,
  type TemplateRendererPort,
} from '@adatechnology/notification-contracts'

const HTML_TAG_REGEX = /<\/?[a-z][a-z0-9-]*(\s[^<>]*)?>/iu

function toTextValues(payload: Readonly<Record<string, unknown>>): Record<string, string> {
  const values: Record<string, string> = {}
  for (const [name, value] of Object.entries(payload)) {
    if (typeof value === 'string' || typeof value === 'number') values[name] = String(value)
  }
  return values
}

export function createHtmlEmailTemplateRenderer(): TemplateRendererPort {
  return {
    render(params) {
      const standard = renderTemplate(params)
      if (params.channel !== 'email') return standard
      if (!HTML_TAG_REGEX.test(params.body)) return standard
      if (findUnsafeEmailHtml(params.body).length > 0) return standard

      const html = interpolateEmailHtml({
        systemHtml: {},
        systemHtmlNames: [],
        template: params.body,
        values: toTextValues(params.payload),
      })
      return { body: htmlToPlainText(html), html, title: standard.title }
    },
  }
}
