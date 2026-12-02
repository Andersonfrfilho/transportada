/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2: a cola do envio com o modelo `nfe.xml-cliente` da T3 — quando o modelo bloqueia o envio, o valor da
 * nota (4 casas no banco) a 2 casas meio para cima, a data em São Paulo e o escape.
 */
import { describe, expect, test } from 'bun:test'

import {
  isNfeXmlMailTemplateUsable,
  nfeXmlAttachmentFileName,
  renderNfeXmlMailFor,
  roundNfeXmlAmountToCents,
} from '../../src/nfe-xml-delivery/domain/nfe-xml-mail.policy.js'

const BODY = '<html><body><!-- mensagem --><p>{{nota}}</p><!-- /mensagem --></body></html>'

describe('cola do e-mail do XML com o modelo (spec 349 T2)', () => {
  test('bloqueia sem modelo, sem assunto, sem área de mensagem, com HTML inseguro ou chave errada', () => {
    const ok = { body: BODY, key: 'nfe.xml-cliente', subject: 'NF-e {{nota}}', version: 1 }
    expect(isNfeXmlMailTemplateUsable(undefined)).toBe(false)
    expect(isNfeXmlMailTemplateUsable({ ...ok, subject: ' ' })).toBe(false)
    expect(isNfeXmlMailTemplateUsable({ ...ok, body: '<html><p>{{nota}}</p></html>' })).toBe(false)
    expect(
      isNfeXmlMailTemplateUsable({
        ...ok,
        body: '<html><body><!-- mensagem --><script>x</script><!-- /mensagem --></body></html>',
      }),
    ).toBe(false)
    expect(isNfeXmlMailTemplateUsable({ ...ok, key: 'nfe.outro' })).toBe(false)
    expect(isNfeXmlMailTemplateUsable(ok)).toBe(true)
    expect(isNfeXmlMailTemplateUsable({ ...ok, subject: 'NF-e {{desconhecida}}' })).toBe(true)
  })

  test.each([
    ['8420.0000', '8420.00'],
    ['8420.5050', '8420.51'],
    ['8420.5', '8420.50'],
    ['0.0049', '0.00'],
    ['0.005', '0.01'],
    ['12', '12.00'],
    ['abc', null],
  ])('valor %s → %s', (amount, expected) => {
    expect(roundNfeXmlAmountToCents(amount)).toBe(expected)
  })

  test('renderiza com o modelo da T3: escape no HTML, valor, data de São Paulo e primeiro nome', () => {
    const rendered = renderNfeXmlMailFor({
      facts: {
        accessKey: '3'.repeat(44),
        carrierName: 'Transportadora',
        driverName: '  Rogério da Silva ',
        emitterName: 'A <b>&</b> B',
        number: '17234',
        officeContact: 'escritorio@t.com.br',
        sentAt: new Date('2026-12-02T01:30:00.000Z'),
        totalValue: '8420.5050',
      },
      template: {
        body: '<html><body><!-- mensagem --><p>{{emitente}} {{valor}} {{data}}</p><!-- /mensagem --></body></html>',
        subject: 'NF-e {{nota}} — XML de {{emitente}}',
      },
    })
    expect(rendered.html).toContain('A &lt;b&gt;&amp;&lt;/b&gt; B R$ 8.420,51 01/12/2026')
    expect(rendered.subject).toBe('NF-e 17234 — XML de A <b>&</b> B')
    expect(rendered.text).toContain('R$ 8.420,51')
  })

  test('sem contato do escritório, o campo nunca sai vazio: cai no nome da transportadora', () => {
    const facts = {
      accessKey: '3'.repeat(44),
      carrierName: 'Fernandes Transportadora',
      driverName: '',
      emitterName: 'Emitente',
      number: '349002',
      officeContact: '  ',
      sentAt: new Date('2026-12-02T01:30:00.000Z'),
      totalValue: '10',
    }
    const rendered = renderNfeXmlMailFor({
      facts,
      template: {
        body: '<!-- mensagem --><p>Fale com o escritório: {{contatoEscritorio}}.</p><!-- /mensagem -->',
        subject: 's',
      },
    })
    expect(rendered.html).toContain('Fale com o escritório: Fernandes Transportadora.')
  })

  test('o anexo se chama NFe<chave>.xml', () => {
    expect(nfeXmlAttachmentFileName('35'.padEnd(44, '1'))).toBe(`NFe${'35'.padEnd(44, '1')}.xml`)
  })
})
