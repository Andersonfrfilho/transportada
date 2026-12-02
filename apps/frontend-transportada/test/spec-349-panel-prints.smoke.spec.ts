/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T7: prints do painel da T4 — cadastro do cliente (marca "precisa receber o XML" e e-mails do tipo
 * "XML da nota") e a parada da rota (marca, e-mails e "guardar no cadastro"), em 1440 e 375, claro e escuro.
 * Dados fictícios. Fora do smoke da CI: rodar com `PLAYWRIGHT_TEST_MATCH=spec-349-panel-prints.smoke.spec.ts`.
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

import { expect, test, type Page, type Route } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockTripWorkspaceApi, STOP_CARD_STOP_ID, TRIP_ID } from './trip-smoke.helper'

test.use({ serviceWorkers: 'block' })

const PRINTS_DIRECTORY = resolve(process.cwd(), '../../specs/349-xml-ao-cliente/prints')
mkdirSync(PRINTS_DIRECTORY, { recursive: true })

const VIEWPORTS = {
  desktop: { height: 1000, width: 1440 },
  mobile: { height: 844, width: 375 },
} as const
const THEMES = ['light', 'dark'] as const

const CLIENT_ID = '00000000-0000-4000-8000-000000000f31'
const CORS = {
  'access-control-allow-headers': 'Authorization, Content-Type, Idempotency-Key',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-origin': '*',
}

async function fulfill(route: Route, body: unknown): Promise<void> {
  if (route.request().method() === 'OPTIONS') {
    await route.fulfill({ headers: CORS, status: 204 })
    return
  }
  await route.fulfill({
    body: JSON.stringify(body),
    contentType: 'application/json',
    headers: CORS,
    status: 200,
  })
}

async function closeMenuWhenOpen(page: Page): Promise<void> {
  await page.waitForTimeout(600)
  const close = page.getByRole('button', { name: 'Fechar menu' })
  if (await close.isVisible()) await close.dispatchEvent('click')
  await page.waitForTimeout(400)
}

async function navigateTo(page: Page, path: string): Promise<void> {
  await page.evaluate((nextPath) => {
    window.history.pushState({}, '', nextPath)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
}

const CLIENT = {
  defaultServiceTimeMinutes: 30,
  deliveryFeeAmount: null,
  displayName: 'Supermercado Boa Compra',
  exceptions: [],
  id: CLIENT_ID,
  needsNfeXml: true,
  notes: '',
  requiresScheduling: false,
  status: 'active',
  taxId: '11222333000144',
  windows: [],
}

const CLIENT_EMAILS = [
  ['a1', 'nfe_xml', 'f***@b***.com.br', 'Fiscal'],
  ['a2', 'nfe_xml', 'r***@b***.com.br', 'Recebimento'],
  ['a3', 'boleto', 'c***@b***.com.br', 'Contas a pagar'],
].map(([id, purpose, addressMasked, label]) => ({
  addressMasked,
  createdAt: '2026-11-20T12:00:00.000Z',
  createdByKind: 'office',
  id: `00000000-0000-4000-8000-000000000f4${id?.slice(1)}`,
  label,
  purpose,
}))

for (const theme of THEMES) {
  for (const [viewport, size] of Object.entries(VIEWPORTS)) {
    test(`print: cadastro do cliente com a marca do XML (${theme}, ${viewport})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.setViewportSize(VIEWPORTS.desktop)
      await mockTripWorkspaceApi({
        mode: 'all-authorized',
        page,
        permissions: ['fleet.read', 'fleet.manage'],
      })
      await page.route(/\/delivery-clients\/[^/]+\/receiving-charge-flag$/, (route) =>
        fulfill(route, { data: null }),
      )
      await page.route(/\/delivery-clients(?:\?.*)?$/, (route) =>
        fulfill(route, { data: [CLIENT], page: { nextCursor: null } }),
      )
      await page.route(new RegExp(`/delivery-clients/${CLIENT_ID}$`, 'u'), (route) =>
        fulfill(route, { data: CLIENT }),
      )
      await page.route(/\/delivery-clients\/[^/]+\/emails(?:\?.*)?$/, (route) =>
        fulfill(route, { data: CLIENT_EMAILS }),
      )
      await page.route(/\/delivery-clients\/[^/]+\/whatsapp(?:\?.*)?$/, (route) =>
        fulfill(route, { data: [] }),
      )
      await loginAsLocalUser(page)
      await closeMenuWhenOpen(page)
      await navigateTo(page, '/clientes')
      await closeMenuWhenOpen(page)
      await page.getByRole('button', { name: 'Abrir' }).first().click()
      const flag = page.getByLabel('Precisa receber o XML da nota')
      await expect(flag).toBeVisible()
      await expect(page.getByText('XML da nota').first()).toBeVisible()
      await page.setViewportSize(size)
      await closeMenuWhenOpen(page)
      await flag.scrollIntoViewIfNeeded()
      await page.screenshot({
        fullPage: true,
        path: resolve(PRINTS_DIRECTORY, `painel-cliente-xml-${viewport}-${theme}.png`),
      })
    })

    test(`print: parada da rota com o XML (${theme}, ${viewport})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.setViewportSize(size)
      await mockTripWorkspaceApi({
        mode: 'stop-card-states',
        page,
        permissions: ['fleet.read', 'trip.manage'],
      })
      await page.route(/\/trips\/[^/]+\/nfe-xml-stops(?:\?.*)?$/, (route) =>
        fulfill(route, {
          data: [
            {
              clientName: 'Supermercado Boa Compra',
              clientNeedsNfeXml: true,
              clientRecipients: [
                { addressMasked: 'f***@b***.com.br', contactId: 'c1', id: 'r1' },
                { addressMasked: 'r***@b***.com.br', contactId: 'c2', id: 'r2' },
              ],
              effectiveRequired: true,
              required: null,
              stopId: STOP_CARD_STOP_ID,
              stopRecipients: [],
            },
          ],
        }),
      )
      await loginAsLocalUser(page)
      await closeMenuWhenOpen(page)
      await navigateTo(page, `/trips/${TRIP_ID}`)
      await closeMenuWhenOpen(page)
      const section = page.getByRole('region', { name: 'XML da nota ao cliente' })
      await expect(section).toBeVisible()
      await section.scrollIntoViewIfNeeded()
      await page.screenshot({
        fullPage: true,
        path: resolve(PRINTS_DIRECTORY, `painel-rota-parada-xml-${viewport}-${theme}.png`),
      })
      await section.getByRole('button', { name: 'Editar' }).click()
      await expect(page.getByLabel('Guardar esta escolha no cadastro do cliente')).toBeVisible()
      await page.getByLabel('Adicionar e-mail').fill('compras@boacompra.example')
      await page.getByLabel('Adicionar e-mail').press('Enter')
      await page.getByLabel('Guardar esta escolha no cadastro do cliente').check()
      await expect(page.getByLabel('Guardar esta escolha no cadastro do cliente')).toBeChecked()
      await expect(page.getByLabel('Guardar esta escolha no cadastro do cliente')).toBeEnabled()
      await page.waitForTimeout(500)
      await page.screenshot({
        fullPage: true,
        path: resolve(PRINTS_DIRECTORY, `painel-rota-parada-xml-editando-${viewport}-${theme}.png`),
      })
    })
  }
}
