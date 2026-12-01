/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T1 (evidence da T0, itens 2 e 3): o contato `nfe_xml` mora na tabela de contatos do cliente, mas **não** é
 * tipo de e-mail de ocorrência — o tipo de ocorrência nunca manda boleto ao e-mail do XML. E o fio de e-mail do envio é
 * o único, além do e-mail de teste, sem contratante.
 */
import { describe, expect, test } from 'bun:test'
import { PgDialect, getTableConfig } from 'drizzle-orm/pg-core'

import {
  CONTRACTOR_MAIL_THREAD_SUBJECT_TYPES,
  CONTRACTOR_MAIL_THREAD_SUBJECT_TYPES_WITHOUT_CONTRACTOR,
} from '../../src/database/contractor-mail.schema.js'
import { deliveryClientContacts } from '../../src/database/delivery-client-contact.schema.js'
import {
  CLIENT_EMAIL_TYPES,
  DELIVERY_CLIENT_CONTACT_PURPOSES,
  DELIVERY_CLIENT_EMAIL_PURPOSES,
  DELIVERY_CLIENT_NFE_XML_PURPOSE,
} from '../../src/shared/delivery-client-email.constant.js'
import { NFE_XML_DELIVERY_MAIL_SUBJECT_TYPE } from '../../src/shared/nfe-xml-delivery.constant.js'

describe('o contato do XML fica fora dos tipos de e-mail da ocorrência', () => {
  test('o cadastro aceita os quatro tipos da 279 e mais o nfe_xml, nessa ordem', () => {
    expect(DELIVERY_CLIENT_CONTACT_PURPOSES).toEqual([
      'boleto',
      'invoice',
      'finance',
      'general',
      'nfe_xml',
    ])
    expect(DELIVERY_CLIENT_NFE_XML_PURPOSE).toBe('nfe_xml')
  })

  test('nem a lista da 279 nem o tipo da ocorrência conhecem nfe_xml', () => {
    expect(DELIVERY_CLIENT_EMAIL_PURPOSES as readonly string[]).not.toContain('nfe_xml')
    expect(CLIENT_EMAIL_TYPES as readonly string[]).not.toContain('nfe_xml')
    expect(CLIENT_EMAIL_TYPES).toEqual(['off', ...DELIVERY_CLIENT_EMAIL_PURPOSES])
  })

  test('a CHECK da tabela de contatos lê a lista do cadastro, não a da ocorrência', () => {
    const check = getTableConfig(deliveryClientContacts).checks.find(
      (entry) => entry.name === 'delivery_client_contacts_purpose_check',
    )
    expect(check).toBeDefined()
    const chunks = check === undefined ? '' : new PgDialect().sqlToQuery(check.value).sql
    for (const purpose of DELIVERY_CLIENT_CONTACT_PURPOSES) expect(chunks).toContain(`'${purpose}'`)
  })
})

describe('o fio de e-mail do envio do XML', () => {
  test('é um tipo de assunto conhecido e não tem contratante', () => {
    expect(NFE_XML_DELIVERY_MAIL_SUBJECT_TYPE).toBe('nfe_xml_delivery')
    expect(CONTRACTOR_MAIL_THREAD_SUBJECT_TYPES).toContain(NFE_XML_DELIVERY_MAIL_SUBJECT_TYPE)
    expect(CONTRACTOR_MAIL_THREAD_SUBJECT_TYPES_WITHOUT_CONTRACTOR).toEqual([
      'setup_test',
      'nfe_xml_delivery',
    ])
  })
})
