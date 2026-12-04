/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354: o módulo entrega o modelo de e-mail em HTML sem escapar o texto do modelo; só os valores são escapados.
 * Corpo de texto, HTML inseguro e canal que não é e-mail seguem o renderizador padrão.
 */
import { describe, expect, test } from 'bun:test'

import { createHtmlEmailTemplateRenderer } from '../../src/notification/infrastructure/html-email-template.renderer.js'

const renderer = createHtmlEmailTemplateRenderer()
const BODY = '<table><tr><td><b>Olá</b> {{link}}</td></tr></table>'

function render(body: string, channel: 'email' | 'inbox', payload: Record<string, unknown>) {
  return renderer.render({ body, channel, locale: 'pt-BR', payload, subject: 'Assunto {{link}}' })
}

describe('renderizador de e-mail HTML do worker (spec 354)', () => {
  test('o texto do modelo sai como HTML, o valor é escapado e o texto puro vem do HTML', async () => {
    const mail = await render(BODY, 'email', { link: 'https://x.com/?a=1&b=<y>' })
    expect(mail.html).toBe(
      '<table><tr><td><b>Olá</b> https://x.com/?a=1&amp;b=&lt;y&gt;</td></tr></table>',
    )
    expect(mail.body).toContain('Olá')
    expect(mail.body).not.toContain('<b>')
    expect(mail.title).toBe('Assunto https://x.com/?a=1&b=<y>')
  })

  test('HTML inseguro, texto simples e outro canal ficam no renderizador padrão', async () => {
    const unsafe = await render('<p>oi</p><script>x</script>', 'email', {})
    expect(unsafe.html).toContain('&lt;script&gt;')
    expect((await render('Olá\nmundo', 'email', {})).html).toBe('Olá<br>mundo')
    expect((await render(BODY, 'inbox', {})).html).toBeUndefined()
  })
})
