/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T3 (D3): o modelo `nfe.xml-cliente` é arquivo versionado, passa na régua, entra no publicador e renderiza com
 * valor escapado. A lista fechada de variáveis é a do contrato (nota, emitente, data, valor, chaveAcesso,
 * transportadora, contatoEscritorio); CPF, telefone e rastreio nunca entram.
 */
import { describe, expect, test } from 'bun:test'

import {
  NFE_XML_CLIENT_TEMPLATE_KEY,
  NFE_XML_CLIENT_TEMPLATE_VARIABLES,
} from '../../src/nfe-xml-delivery/domain/nfe-xml-mail-template.constant.js'
import {
  assessNfeXmlClientMailTemplate,
  buildNfeXmlClientValues,
  formatNfeXmlBrl,
  renderNfeXmlClientMail,
} from '../../src/nfe-xml-delivery/domain/nfe-xml-mail-template.policy.js'
import {
  planOccurrenceMailTemplatePublication,
  readNfeXmlTemplateFiles,
} from '../../src/occurrence-conversation/application/occurrence-mail-templates-publish.service.js'

const files = readNfeXmlTemplateFiles()
const file = (() => {
  const found = files.find((candidate) => candidate.key === NFE_XML_CLIENT_TEMPLATE_KEY)
  if (found === undefined) throw new Error('sem o arquivo do modelo nfe.xml-cliente')
  return found
})()

const FACTS = {
  accessKey: '35261112345678000190550010000172341000172349',
  companyDisplayName: 'Transportes <Exemplo> & Cia',
  deliveredOn: '2026-12-01',
  issuerName: 'Distribuidora Alfa Ltda',
  number: '17234',
  officeContact: 'contato@transportadora.com.br',
  totalValue: '8420',
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/gu)].map((match) => match[1] ?? '')
}

describe('o modelo nfe.xml-cliente: o arquivo (spec 349 T3)', () => {
  test('um arquivo só, chave nfe.xml-cliente, assunto da spec', () => {
    expect(files.map((item) => item.key)).toEqual(['nfe.xml-cliente'])
    expect(file.subject).toBe('NF-e {{nota}} — XML de {{emitente}}')
  })

  test('passa na régua e o publicador o aceita como create', () => {
    expect(assessNfeXmlClientMailTemplate({ key: file.key, template: file })).toEqual([])
    const plan = planOccurrenceMailTemplatePublication({
      active: new Map(),
      overwrite: [],
      templates: files,
    })
    expect(plan.invalid).toEqual([])
    expect(plan.entries.map((entry) => `${entry.channel}:${entry.key}:${entry.verdict}`)).toEqual([
      'email:nfe.xml-cliente:create',
    ])
  })

  test('usa só a lista fechada e todas as variáveis aparecem no modelo', () => {
    const allowed = NFE_XML_CLIENT_TEMPLATE_VARIABLES.map((variable) => variable.name).sort()
    expect(allowed).toEqual([
      'chaveAcesso',
      'contatoEscritorio',
      'data',
      'emitente',
      'nota',
      'transportadora',
      'valor',
    ])
    const used = new Set(placeholders(`${file.subject}${file.body}`))
    expect([...used].sort()).toEqual(allowed)
    for (const forbidden of ['cpf', 'telefone', 'telefoneMotorista', 'linkRastreio']) {
      expect(used.has(forbidden)).toBe(false)
    }
  })

  test('o texto do modelo traz o aviso do arquivo original e o contato do escritório', () => {
    expect(file.body).toContain('XML original da nota, sem nenhuma alteração')
    expect(file.body).toContain('{{contatoEscritorio}}')
  })
})

describe('a régua do modelo nfe.xml-cliente (spec 349 T3)', () => {
  const codes = (body: string, subject = file.subject, key = file.key) =>
    assessNfeXmlClientMailTemplate({ key, template: { body, subject } }).map((p) => p.code)

  test('variável fora da lista, sem área de mensagem, sem assunto, chave estranha e HTML inseguro recusam', () => {
    expect(
      assessNfeXmlClientMailTemplate({
        key: file.key,
        template: { body: `${file.body}{{cpfMotorista}}`, subject: 'x' },
      }),
    ).toEqual([{ code: 'unknown_variables', variables: ['cpfMotorista'] }])
    expect(codes(file.body.replace('<!-- mensagem -->', ''))).toEqual(['missing_message_area'])
    expect(codes(file.body, '  ')).toEqual(['empty_subject'])
    expect(codes(file.body, 'x', 'nfe.outro')).toEqual(['unknown_key'])
    expect(codes(`${file.body}<script>x</script>`)).toEqual(['unsafe_html'])
    expect(codes(`${file.body}{{nota}`)).toEqual(['malformed_placeholder'])
  })
})

describe('a renderização do modelo nfe.xml-cliente (spec 349 T3)', () => {
  test('os valores saem escapados, o assunto sai interpolado e o texto puro equivale', () => {
    const mail = renderNfeXmlClientMail({
      template: file,
      values: buildNfeXmlClientValues(FACTS),
    })
    expect(mail.subject).toBe('NF-e 17234 — XML de Distribuidora Alfa Ltda')
    expect(mail.html).toContain('Transportes &lt;Exemplo&gt; &amp; Cia')
    expect(mail.html).not.toContain('<Exemplo>')
    expect(mail.html).toContain('R$ 8.420,00')
    expect(mail.html).toContain('01/12/2026')
    expect(mail.html).not.toContain('entregue por')
    expect(mail.html).toContain(FACTS.accessKey)
    expect(mail.html).not.toContain('{{')
    expect(mail.text.replace(/\s+/gu, ' ')).toContain(
      'Segue em anexo o XML da NF-e 17234, da carga transportada por Transportes <Exemplo> & Cia. Enviado em 01/12/2026.',
    )
    expect(mail.text).toContain('Transportes <Exemplo> & Cia')
    expect(mail.text).not.toContain('<td')
  })

  test('variável fora da lista no modelo editado sai vazia e não derruba o envio', () => {
    const mail = renderNfeXmlClientMail({
      template: {
        body: '<!-- mensagem -->a{{naoExiste}}b<!-- /mensagem -->',
        subject: 's {{naoExiste}}',
      },
      values: buildNfeXmlClientValues(FACTS),
    })
    expect(mail.html).toContain('ab')
    expect(mail.subject).toBe('s')
  })

  test('dinheiro em texto: milhar, centavos e recusa de valor inválido', () => {
    expect(formatNfeXmlBrl('8420')).toBe('R$ 8.420,00')
    expect(formatNfeXmlBrl('1234567.5')).toBe('R$ 1.234.567,50')
    expect(formatNfeXmlBrl('0.05')).toBe('R$ 0,05')
    expect(() => formatNfeXmlBrl('1e3')).toThrow()
  })
})
