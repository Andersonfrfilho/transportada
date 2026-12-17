/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.2: `GET /whatsapp-command-origins?kind=&id=`. `cte_batch` exige `cte.read`, `billing_invoice` exige
 * `billing.read`; `companyId` só vem do contexto; documento de outra empresa, pedido da Meta e documento sem pedido
 * são 404 sem vazar nada; o jid do grupo nunca sai; query `.strict()`.
 */
import { describe, expect, test } from 'bun:test'

import { jsonRequest, responseData } from '../fixtures/freight-region-http.fixture'
import {
  BATCH_ID,
  BILLING_ONLY,
  COMPANY_ID,
  CTE_ONLY,
  GROUP_JID,
  INVOICE_ID,
  META_BATCH_ID,
  NO_READ,
  NO_REQUEST_ID,
  OTHER_COMPANY_BATCH_ID,
  PHONE,
  REMOVED_GROUP_BATCH_ID,
  REQUESTED_AT,
  createOriginFixture,
} from '../fixtures/whatsapp-command-origin.fixture'

const PATH = '/whatsapp-command-origins'
const get = (query: string) => jsonRequest({ method: 'GET', path: `${PATH}?${query}` })

describe('a rota de origem do pedido pelo WhatsApp (spec 355 T5.2)', () => {
  test('sem autenticação responde 401 e nada é consultado', async () => {
    const fixture = createOriginFixture({ authenticated: false })

    expect((await fixture.handle(get(`kind=cte_batch&id=${BATCH_ID}`))).status).toBe(401)
    expect(fixture.calls).toEqual([])
  })

  test('sem nenhuma das duas permissões de leitura responde 403 e nada é consultado', async () => {
    const fixture = createOriginFixture({ permissions: NO_READ })

    expect((await fixture.handle(get(`kind=cte_batch&id=${BATCH_ID}`))).status).toBe(403)
    expect((await fixture.handle(get(`kind=billing_invoice&id=${INVOICE_ID}`))).status).toBe(403)
    expect(fixture.calls).toEqual([])
  })

  test('cte_batch exige cte.read e billing_invoice exige billing.read', async () => {
    const billingOnly = createOriginFixture({ permissions: BILLING_ONLY })
    const cteOnly = createOriginFixture({ permissions: CTE_ONLY })

    expect((await billingOnly.handle(get(`kind=cte_batch&id=${BATCH_ID}`))).status).toBe(403)
    expect((await cteOnly.handle(get(`kind=billing_invoice&id=${INVOICE_ID}`))).status).toBe(403)
    expect(billingOnly.calls).toEqual([])
    expect(cteOnly.calls).toEqual([])
    expect((await billingOnly.handle(get(`kind=billing_invoice&id=${INVOICE_ID}`))).status).toBe(
      200,
    )
    expect((await cteOnly.handle(get(`kind=cte_batch&id=${BATCH_ID}`))).status).toBe(200)
  })

  test('lote e fatura criados pelo grupo devolvem canal, nome do grupo, telefone e data', async () => {
    const fixture = createOriginFixture()

    for (const query of [
      `kind=cte_batch&id=${BATCH_ID}`,
      `kind=billing_invoice&id=${INVOICE_ID}`,
    ]) {
      const response = await fixture.handle(get(query))
      expect(response.status).toBe(200)
      expect(await responseData(response)).toEqual({
        channel: 'evolution_group',
        groupName: 'Escritório — CT-e',
        requestedAt: REQUESTED_AT,
        requesterPhone: PHONE,
      })
    }
  })

  test('a consulta usa a empresa do contexto e nunca devolve o jid do grupo', async () => {
    const fixture = createOriginFixture()

    const response = await fixture.handle(get(`kind=cte_batch&id=${BATCH_ID}`))

    expect(fixture.calls).toEqual([
      { companyId: COMPANY_ID, documentId: BATCH_ID, documentKind: 'cte_batch' },
    ])
    expect(JSON.stringify(await response.json())).not.toContain(GROUP_JID.split('@')[0] ?? '')
  })

  test('cadastro do grupo removido cai no nome genérico, não no jid', async () => {
    const fixture = createOriginFixture()

    const response = await fixture.handle(get(`kind=cte_batch&id=${REMOVED_GROUP_BATCH_ID}`))

    expect(response.status).toBe(200)
    expect(await responseData<{ groupName: string }>(response)).toMatchObject({
      groupName: 'grupo do WhatsApp',
    })
  })

  test('pedido da Meta, documento sem pedido e documento de outra empresa são 404', async () => {
    const fixture = createOriginFixture()

    for (const query of [
      `kind=cte_batch&id=${META_BATCH_ID}`,
      `kind=cte_batch&id=${NO_REQUEST_ID}`,
      `kind=cte_batch&id=${OTHER_COMPANY_BATCH_ID}`,
      `kind=billing_invoice&id=${BATCH_ID}`,
    ]) {
      const response = await fixture.handle(get(query))
      expect(response.status).toBe(404)
      expect(JSON.stringify(await response.json())).not.toContain('5511')
    }
  })

  test('kind inválido, id que não é uuid, parâmetro faltando ou extra e companyId na query são 400', async () => {
    const fixture = createOriginFixture()

    for (const query of [
      `kind=nfse_invoice&id=${BATCH_ID}`,
      'kind=cte_batch&id=nao-e-uuid',
      `id=${BATCH_ID}`,
      'kind=cte_batch',
      `kind=cte_batch&id=${BATCH_ID}&companyId=${COMPANY_ID}`,
      `kind=cte_batch&kind=billing_invoice&id=${BATCH_ID}`,
    ]) {
      expect((await fixture.handle(get(query))).status).toBe(400)
    }
    expect(fixture.calls).toEqual([])
  })
})
