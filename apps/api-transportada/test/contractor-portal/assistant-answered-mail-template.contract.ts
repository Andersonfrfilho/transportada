/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 (decisão do dono, 03/12/2026): o e-mail "pergunta respondida" é arquivo `.html` versionado, passa na régua,
 * entra no publicador como `create`, não tem variável para a pergunta nem para a resposta e renderiza com o endereço
 * escapado pelo renderizador de e-mail HTML.
 */
import { describe, expect, test } from 'bun:test'

import {
  assessContractorAssistantAnsweredMailTemplate,
  CONTRACTOR_ASSISTANT_ANSWERED_TEMPLATE_VARIABLES,
} from '../../src/contractor-portal/domain/contractor-assistant-answered-mail-template.policy.js'
import { NOTIFICATION_TEMPLATE_KEY } from '../../src/notification/domain/notification-catalog.constant.js'
import { createHtmlEmailTemplateRenderer } from '../../src/notification/infrastructure/html-email-template.renderer.js'
import {
  planOccurrenceMailTemplatePublication,
  readContractorAssistantMailTemplateFile,
} from '../../src/occurrence-conversation/application/occurrence-mail-templates-publish.service.js'

const file = readContractorAssistantMailTemplateFile()

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/gu)].map((match) => match[1] ?? '')
}

describe('o modelo do e-mail "pergunta respondida": o arquivo (spec 354)', () => {
  test('chave do aviso, assunto fixo, passa na régua e o publicador o aceita como create', () => {
    expect(file.key).toBe(NOTIFICATION_TEMPLATE_KEY.TRIP_CONTRACTOR_ASSISTANT_ANSWERED)
    expect(file.subject).toBe('Sua pergunta no portal foi respondida')
    expect(
      assessContractorAssistantAnsweredMailTemplate({ key: file.key, template: file }),
    ).toEqual([])
    const plan = planOccurrenceMailTemplatePublication({
      active: new Map(),
      overwrite: [],
      templates: [file],
    })
    expect(plan.invalid).toEqual([])
    expect(plan.entries.map((entry) => `${entry.channel}:${entry.key}:${entry.verdict}`)).toEqual([
      'email:trip.contractor-assistant-answered:create',
    ])
  })

  test('só a variável do endereço do portal: nenhuma para a pergunta ou a resposta da equipe', () => {
    expect(CONTRACTOR_ASSISTANT_ANSWERED_TEMPLATE_VARIABLES).toEqual(['linkMinhasPerguntas'])
    expect([...new Set(placeholders(`${file.subject}${file.body}`))]).toEqual([
      'linkMinhasPerguntas',
    ])
    for (const forbidden of ['resposta', 'pergunta', 'answer', 'question', 'texto']) {
      expect(placeholders(file.body)).not.toContain(forbidden)
    }
  })

  test('HTML de e-mail: tabelas e estilos inline, sem script, evento, iframe, form nem CSS externo', () => {
    expect(file.body).toContain('<table')
    expect(file.body).toContain('style="')
    expect(file.body).not.toMatch(/<(?:script|iframe|form|link|style)\b/iu)
    expect(file.body).not.toMatch(/\son[a-z]+\s*=|javascript:|var\(|display:\s*(?:flex|grid)/iu)
  })
})

describe('a régua do modelo "pergunta respondida" (spec 354)', () => {
  const codes = (body: string, subject = file.subject, key = file.key) =>
    assessContractorAssistantAnsweredMailTemplate({ key, template: { body, subject } }).map(
      (problem) => problem.code,
    )

  test('variável da resposta, sem área de mensagem, sem assunto, chave estranha e HTML inseguro recusam', () => {
    expect(
      assessContractorAssistantAnsweredMailTemplate({
        key: file.key,
        template: { body: `${file.body}{{resposta}}`, subject: 'x' },
      }),
    ).toEqual([{ code: 'unknown_variables', variables: ['resposta'] }])
    expect(codes(file.body.replace('<!-- mensagem -->', ''))).toEqual(['missing_message_area'])
    expect(codes(file.body, '  ')).toEqual(['empty_subject'])
    expect(codes(file.body, 'x', 'trip.outro')).toEqual(['unknown_key'])
    expect(codes(`${file.body}<script>x</script>`)).toEqual(['unsafe_html'])
    expect(codes(`${file.body}{{linkMinhasPerguntas}`)).toEqual(['malformed_placeholder'])
  })
})

describe('a renderização do e-mail HTML pelo módulo de notificação (spec 354)', () => {
  const renderer = createHtmlEmailTemplateRenderer()
  const render = (body: string, channel: 'email' | 'inbox', payload: Record<string, unknown>) =>
    renderer.render({ body, channel, locale: 'pt-BR', payload, subject: file.subject }) as {
      body: string
      html?: string
    }

  test('o texto do modelo sai como HTML e só o valor é escapado', () => {
    const mail = render(file.body, 'email', {
      linkMinhasPerguntas: 'https://portal.exemplo.com.br/?a=1&b=<x>',
      questionId: 'q-1',
    })
    expect(mail.html).toContain('<table')
    expect(mail.html).toContain('https://portal.exemplo.com.br/?a=1&amp;b=&lt;x&gt;')
    expect(mail.html).not.toContain('{{')
    expect(mail.body).toContain('Minhas perguntas')
    expect(mail.body).not.toContain('<td')
  })

  test('HTML inseguro, corpo de texto e outro canal seguem o renderizador padrão (nada de HTML do modelo)', () => {
    const unsafe = render('<p>oi</p><script>x</script>', 'email', {})
    expect(unsafe.html).not.toContain('<script>')
    expect(unsafe.html).toContain('&lt;script&gt;')
    expect(render('Olá\nmundo', 'email', {}).html).toBe('Olá<br>mundo')
    expect(render(file.body, 'inbox', {}).html).toBeUndefined()
  })
})
