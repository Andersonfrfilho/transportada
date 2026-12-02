/* Copyright (c) 2026 Ada Technology. MIT License. */
/**
 * Prints da revisão de design (`web.md` §15) do envio do XML ao cliente (spec 349 T5): o menu "Mais ações" da nota com
 * o aviso da parada, a folha de envio e o estado "XML enviado". Fora do smoke da CI — roda com
 * `PLAYWRIGHT_TEST_MATCH=nfe-xml-prints.smoke.spec.ts`, o bypass de fumaça e `PRINTS_DIR` (por padrão `specs/349-xml-ao-cliente/prints/`).
 * Três cenas × claro/escuro × 375/1440. A API do XML é dublê.
 */
import { resolve } from 'node:path'

import { expect, test } from '@playwright/test'

import type { Page } from '@playwright/test'
import { registerInstallationBrandMock } from './installation-brand-smoke.helper'
import { registerNotificationMocks } from './notification-smoke.helper'
import { mockDriverTripApi } from './driver-trip-smoke.helper'

const PRINTS_DIRECTORY =
  process.env.PRINTS_DIR ?? resolve(process.cwd(), '../../specs/349-xml-ao-cliente/prints')
const VIEWPORTS = {
  desktop: { height: 900, width: 1440 },
  mobile: { height: 812, width: 375 },
} as const
const KEYCLOAK = 'http://localhost:58080'
const REALM_PATH = '/realms/transportada-local'
const CORS = {
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-origin': 'http://localhost:53112',
  'access-control-allow-credentials': 'true',
}

function jwt(claims: Record<string, unknown>): string {
  const encode = (value: unknown): string =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.sig`
}

/**
 * Sem Keycloak no ambiente (sem Docker), o login é um dublê só de impressão: descoberta, `auth`
 * (volta com `code`) e `token` (JWT sem assinatura, que o keycloak-js só decodifica). A viagem e o
 * resto continuam sendo os mesmos dublês do smoke.
 */
async function stubKeycloakAndLogin(page: Page): Promise<void> {
  let nonce = ''
  await page.route(`${KEYCLOAK}/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ headers: CORS, status: 204 })
      return
    }
    if (url.pathname.endsWith('/auth')) {
      nonce = url.searchParams.get('nonce') ?? ''
      const redirect = url.searchParams.get('redirect_uri') ?? ''
      const state = url.searchParams.get('state') ?? ''
      await route.fulfill({
        headers: {
          location: `${redirect}#state=${state}&session_state=s1&iss=${encodeURIComponent(`${KEYCLOAK}${REALM_PATH}`)}&code=fake`,
        },
        status: 302,
      })
      return
    }
    if (url.pathname.endsWith('/token')) {
      const now = Math.floor(Date.now() / 1000)
      const claims = {
        aud: 'transportada-spa',
        exp: now + 36_000,
        iat: now,
        iss: `${KEYCLOAK}${REALM_PATH}`,
        name: 'Motorista Teste',
        nonce,
        preferred_username: 'local-user',
        realm_access: { roles: ['driver'] },
        sid: 's1',
        sub: '00000000-0000-4000-8000-0000000000aa',
      }
      await route.fulfill({
        body: JSON.stringify({
          access_token: jwt({ ...claims, typ: 'Bearer' }),
          expires_in: 36_000,
          id_token: jwt({ ...claims, typ: 'ID' }),
          refresh_expires_in: 36_000,
          refresh_token: jwt({ ...claims, typ: 'Refresh' }),
          session_state: 's1',
          token_type: 'Bearer',
        }),
        contentType: 'application/json',
        headers: CORS,
      })
      return
    }
    await route.fulfill({
      body: JSON.stringify({ issuer: `${KEYCLOAK}${REALM_PATH}` }),
      contentType: 'application/json',
      headers: CORS,
    })
  })
  await page.addInitScript(() => {
    window.sessionStorage.setItem(
      'transportada.smoke-auth-me',
      JSON.stringify({ data: { roles: ['driver'] } }),
    )
  })
  await registerNotificationMocks(page)
  await registerInstallationBrandMock(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Minha viagem' })).toBeVisible({
    timeout: 20_000,
  })
}

const THEMES = ['light', 'dark'] as const

const RECIPIENTS = [
  {
    addressMasked: 'c***@bompreco.com.br',
    contactId: '00000000-0000-4000-8000-0000000003a1',
    label: 'Compras',
    nfeRecipient: false,
    preselected: true,
    source: 'client',
    stopRecipientId: null,
  },
  {
    addressMasked: 'f***@bompreco.com.br',
    contactId: '00000000-0000-4000-8000-0000000003a2',
    label: 'Financeiro',
    nfeRecipient: false,
    preselected: true,
    source: 'client',
    stopRecipientId: null,
  },
]

type Scene = 'enviado' | 'folha' | 'menu'

async function mockNfeXml(page: Page, scene: Scene): Promise<void> {
  const sentAt = new Date()
  sentAt.setHours(14, 32, 0, 0)
  const deliveries =
    scene === 'enviado'
      ? RECIPIENTS.map((recipient, index) => ({
          addressMasked: recipient.addressMasked,
          channel: 'app',
          deliveryId: `00000000-0000-4000-8000-0000000003b${index}`,
          reason: null,
          requestedAt: sentAt.toISOString(),
          sentAt: sentAt.toISOString(),
          status: 'sent',
        }))
      : []
  await page.route('**/me/trips/current/documents/*/nfe-xml-delivery', async (route) => {
    const headers = { ...CORS, 'access-control-allow-origin': '*' }
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ headers, status: 204 })
      return
    }
    await route.fulfill({
      body: JSON.stringify({
        data: {
          clientHasRegistered: true,
          dailyRemaining: 3,
          deliveries,
          recipients: RECIPIENTS,
          required: true,
        },
      }),
      contentType: 'application/json',
      headers,
    })
  })
}

for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of THEMES) {
    for (const scene of ['menu', 'folha', 'enviado'] as const) {
      test(`print: XML ao cliente, ${scene} (${viewport.width} ${theme})`, async ({ page }) => {
        await page.setViewportSize(viewport)
        await page.emulateMedia({ colorScheme: theme })
        await page.context().grantPermissions(['geolocation'])
        await page.context().setGeolocation({ latitude: -23.5505, longitude: -46.6333 })
        await mockDriverTripApi({ page })
        await mockNfeXml(page, scene)
        await stubKeycloakAndLogin(page)

        const more = page.getByRole('button', { name: 'Mais ações' }).first()
        await more.scrollIntoViewIfNeeded()
        await more.click()
        if (scene === 'folha') {
          await page
            .getByRole('button', { name: /^Enviar o XML da/u })
            .first()
            .click()
          const dialog = page.getByRole('dialog')
          await expect(dialog.getByText('c***@bompreco.com.br')).toBeVisible()
          await dialog.getByRole('button', { name: 'Adicionar outro e-mail' }).click()
          await dialog.getByLabel('Outro e-mail do cliente').fill('recebimento@bompreco.com.br')
        }
        if (scene === 'enviado') {
          await expect(page.getByText(/XML enviado às 14:32 para 2 e‑mails/u).first()).toBeVisible()
        }
        await page.mouse.move(0, 0)
        /** A splash só some por transição de opacidade (`animations: 'disabled'` a devolve ao início): o print a esconde de vez. */
        await page.addStyleTag({ content: '#splash { display: none !important; }' })
        if (scene === 'menu') {
          await expect(page.getByText(/precisa receber o XML da nota/u).first()).toBeVisible()
          await page
            .getByRole('button', { name: /^Enviar o XML da/u })
            .first()
            .scrollIntoViewIfNeeded()
        }
        await page.screenshot({
          animations: 'disabled',
          path: resolve(PRINTS_DIRECTORY, `motorista-xml-${scene}-${viewportName}-${theme}.png`),
        })
        await expect
          .poll(() => page.evaluate(() => document.body.scrollWidth <= document.body.clientWidth))
          .toBe(true)
      })
    }
  }
}
