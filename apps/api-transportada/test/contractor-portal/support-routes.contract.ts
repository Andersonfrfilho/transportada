/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { createRequestHandler } from '../../src/http/request-handler.service.js'
import { createReadContractorSupportUseCase } from '../../src/contractor-portal/application/read-contractor-support.use-case.js'
import { resolveSupportWhatsapp } from '../../src/contractor-portal/domain/contractor-support.policy.js'
import { createContractorSupportRoutes } from '../../src/contractor-portal/presentation/contractor-support.routes.js'
import type { CompanyContactSettings } from '../../src/companies/application/company-contacts.port.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  authenticatedContext,
  CORRELATION_ID,
  createTestRouter,
  FRONTEND_ORIGIN,
  jsonRequest,
} from '../fixtures/freight-region-http.fixture.js'

const TRACK_PERMISSIONS: CompanyContext['permissions'] = new Set(['deliveries.track'] as const)

function phone(value: string, isWhatsapp: boolean) {
  return { isWhatsapp, kind: 'phone', label: '', value } as const
}

function createFixture(
  settings: CompanyContactSettings,
  permissions?: CompanyContext['permissions'],
) {
  const loads: unknown[] = []
  const handleRequest = createRequestHandler({
    createCorrelationId: () => CORRELATION_ID,
    frontendOrigins: [FRONTEND_ORIGIN],
    logger: { error() {}, info() {}, warn() {} },
    requestTimeoutSeconds: 10,
    router: createTestRouter({
      context: authenticatedContext(permissions ?? TRACK_PERMISSIONS),
      routes: createContractorSupportRoutes({
        readSupport: createReadContractorSupportUseCase({
          contacts: {
            async load(input) {
              loads.push(structuredClone(input))
              return settings
            },
            async replace() {
              throw new Error('a rota do portal nunca escreve contato')
            },
          },
        }),
      }),
    }),
  })

  return { handle: (request: Request) => handleRequest(request, { timeout() {} }), loads }
}

describe('o número de WhatsApp da empresa no portal (spec 348 T5)', () => {
  test('escolhe o primeiro telefone marcado como WhatsApp e acrescenta o DDI', () => {
    expect(
      resolveSupportWhatsapp([
        phone('1633334444', false),
        phone('16999998888', true),
        phone('16988887777', true),
      ]),
    ).toBe('5516999998888')
  })

  test('mantém o número que já traz DDI e ignora e-mail e telefone sem marca', () => {
    expect(resolveSupportWhatsapp([phone('5516999998888', true)])).toBe('5516999998888')
    expect(
      resolveSupportWhatsapp([
        { isWhatsapp: false, kind: 'email', value: 'a@b.com' },
        phone('16999998888', false),
      ]),
    ).toBeNull()
    expect(resolveSupportWhatsapp([])).toBeNull()
    expect(resolveSupportWhatsapp([phone('12345', true)])).toBeNull()
  })

  test('publica só o número, e a empresa vem do contexto', async () => {
    const fixture = createFixture({
      contacts: [phone('16999998888', true)],
      socialLinks: [],
    })

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/support' }),
    )

    expect(response.status).toBe(200)
    const body = (await response.json()) as { data: Record<string, unknown> }
    expect(body.data).toEqual({ whatsapp: '5516999998888' })
    expect(fixture.loads).toHaveLength(1)
  })

  test('sem número configurado responde null (a tela esconde o botão)', async () => {
    const fixture = createFixture({ contacts: [], socialLinks: [] })

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/support' }),
    )

    expect(((await response.json()) as { data: unknown }).data).toEqual({ whatsapp: null })
  })

  test('sem deliveries.track a rota recusa', async () => {
    const fixture = createFixture({ contacts: [], socialLinks: [] }, new Set())

    const response = await fixture.handle(
      jsonRequest({ method: 'GET', path: '/client/me/support' }),
    )

    expect(response.status).toBe(403)
    expect(fixture.loads).toHaveLength(0)
  })
})
