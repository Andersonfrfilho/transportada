/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Prints da revisão de design (`web.md` §15) do painel "Provedor da NFS-e" (spec 345 T4.1), em tema claro e
 * escuro, no desktop (1440) e no celular (390), nos estados pronto, sem certificado e com a confirmação aberta.
 * Fora do smoke da CI: rodar com `PLAYWRIGHT_TEST_MATCH=nfse-provider-prints.smoke.spec.ts`.
 */
import { resolve } from 'node:path'

import { expect, test, type Page, type Route } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockTripWorkspaceApi } from './trip-smoke.helper'

test.use({ serviceWorkers: 'block' })

const PRINTS_DIRECTORY =
  process.env.NFSE_PROVIDER_PRINTS_DIRECTORY ??
  resolve(process.cwd(), '../../tmp/nfse-provider-prints')
const VIEWPORTS = {
  desktop: { height: 900, width: 1440 },
  mobile: { height: 844, width: 390 },
} as const
const THEMES = ['light', 'dark'] as const
const CORS = {
  'access-control-allow-headers': 'Authorization, Content-Type, Idempotency-Key',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-origin': '*',
}

const READY = {
  certificate: { expiresAt: '2027-06-01T00:00:00.000Z', ready: true },
  fiscalEnvironment: 'production',
  profiles: { active: 2, withoutNationalTaxation: 0 },
  provider: 'nacional',
  updatedAt: '2026-11-28T21:00:00.000Z',
}
const NO_CERTIFICATE = {
  ...READY,
  certificate: { expiresAt: null, ready: false },
  fiscalEnvironment: 'homologation',
  profiles: { active: 3, withoutNationalTaxation: 2 },
  provider: 'nota_rp',
  updatedAt: null,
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

async function mockApi(page: Page, settings: unknown): Promise<void> {
  await mockTripWorkspaceApi({
    mode: 'all-authorized',
    page,
    permissions: ['nfse.read', 'settings.manage'],
  })
  await page.route(/\/nfse-service-invoices(?:\?.*)?$/, (route) =>
    fulfill(route, { data: [], page: { nextCursor: null } }),
  )
  await page.route(/\/nfse-emission-profiles(?:\?.*)?$/, (route) =>
    fulfill(route, { data: [], page: { nextCursor: null } }),
  )
  await page.route(/\/nfse-provider-credentials(?:\?.*)?$/, (route) => fulfill(route, { data: [] }))
  await page.route(/\/company-settings\/nfse-provider$/, (route) =>
    fulfill(route, { data: settings }),
  )
}

async function openSettingsTab(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.history.pushState({}, '', '/nfse-invoices')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.getByRole('tab', { name: /configura/iu }).click()
  await expect(page.getByRole('heading', { name: 'Provedor da NFS-e' })).toBeVisible()
}

for (const theme of THEMES) {
  for (const [viewport, size] of Object.entries(VIEWPORTS)) {
    test(`print: provedor da NFS-e (${theme}, ${viewport})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.setViewportSize(size)
      await mockApi(page, READY)
      await loginAsLocalUser(page)
      await openSettingsTab(page)
      await expect(page.getByText(/Certificado A1 ativo/u)).toBeVisible()
      await page.screenshot({
        fullPage: true,
        path: resolve(PRINTS_DIRECTORY, `pronto-${theme}-${viewport}.png`),
      })
    })

    test(`print: provedor sem certificado e confirmação (${theme}, ${viewport})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.setViewportSize(size)
      await mockApi(page, NO_CERTIFICATE)
      await loginAsLocalUser(page)
      await openSettingsTab(page)
      await expect(page.getByText(/Sem certificado A1/u).first()).toBeVisible()
      await page.screenshot({
        fullPage: true,
        path: resolve(PRINTS_DIRECTORY, `sem-certificado-${theme}-${viewport}.png`),
      })
      await page.getByRole('button', { name: 'Provedor de emissão' }).click()
      await page.getByRole('option', { name: /Sistema Nacional/u }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.screenshot({
        path: resolve(PRINTS_DIRECTORY, `confirmacao-${theme}-${viewport}.png`),
      })
    })
  }
}
