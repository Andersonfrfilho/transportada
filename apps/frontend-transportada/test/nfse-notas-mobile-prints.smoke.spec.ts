/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Prints da revisão de design (`web.md` §15) da lista "Notas de serviço" da NFS-e: no celular cada nota é um cartão
 * com tomador, valor, situação e número; no desktop segue tabela. Tema claro e escuro, desktop (1440) e celular (375).
 * Fora do smoke da CI: rodar com `PLAYWRIGHT_TEST_MATCH=nfse-notas-mobile-prints.smoke.spec.ts`.
 */
import { resolve } from 'node:path'

import { expect, test, type Page, type Route } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockTripWorkspaceApi } from './trip-smoke.helper'
import {
  AUTHORIZED_INVOICE_LIST_ITEM,
  INVOICE_LIST_ITEM,
} from './nfse-invoice/nfse-invoice.fixture'

test.use({ serviceWorkers: 'block' })

const PRINTS_DIRECTORY =
  process.env.NFSE_NOTAS_PRINTS_DIRECTORY ?? resolve(process.cwd(), '../../tmp/nfse-notas-prints')
const VIEWPORTS = {
  desktop: { height: 900, width: 1440 },
  mobile: { height: 844, width: 375 },
} as const
const THEMES = ['light', 'dark'] as const
const CORS = {
  'access-control-allow-headers': 'Authorization, Content-Type, Idempotency-Key',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-origin': '*',
}
const ITEMS = [
  AUTHORIZED_INVOICE_LIST_ITEM,
  INVOICE_LIST_ITEM,
  {
    ...AUTHORIZED_INVOICE_LIST_ITEM,
    id: 'a1',
    providerNumber: '64',
    takerLegalName: 'Transportes Modelo S.A.',
  },
]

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

async function mockApi(page: Page): Promise<void> {
  await mockTripWorkspaceApi({
    mode: 'all-authorized',
    page,
    permissions: ['nfse.read', 'nfse.manage', 'settings.manage'],
  })
  await page.route(/\/nfse-service-invoices(?:\?.*)?$/, (route) =>
    fulfill(route, { data: ITEMS, page: { nextCursor: null } }),
  )
  await page.route(/\/nfse-emission-profiles(?:\?.*)?$/, (route) =>
    fulfill(route, { data: [], page: { nextCursor: null } }),
  )
}

for (const theme of THEMES) {
  for (const [viewport, size] of Object.entries(VIEWPORTS)) {
    test(`print: notas de serviço (${theme}, ${viewport})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.setViewportSize(size)
      await mockApi(page)
      await loginAsLocalUser(page)
      await page.evaluate(() => {
        window.history.pushState({}, '', '/nfse-invoices')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      await expect(page.getByText('Transportes Modelo S.A.').first()).toBeVisible()
      await page.screenshot({
        fullPage: true,
        path: resolve(PRINTS_DIRECTORY, `notas-${theme}-${viewport}.png`),
      })
    })
  }
}
