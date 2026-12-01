/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T4: os prints da revisão de design (`web.md` §15) — a ficha do cliente com "Precisa receber o XML" e o tipo
 * "XML da nota" nos e-mails, e o bloco "XML da nota ao cliente" da parada da viagem (leitura e edição), em tema claro e
 * escuro, no desktop (1440) e no celular (375). Fora do smoke da CI (o `testMatch` do `playwright.config.ts` é uma lista
 * explícita): rodar com `PLAYWRIGHT_TEST_MATCH=spec-349-prints.smoke.spec.ts`.
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

import { expect, test, type Page, type Route } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockTripWorkspaceApi, STOP_CARD_STOP_ID, TRIP_ID } from './trip-smoke.helper'

test.use({ serviceWorkers: 'block' })

const PRINTS_DIRECTORY =
  process.env.SPEC_349_PRINTS_DIRECTORY ?? resolve(process.cwd(), '../../tmp/349-prints-t4')
mkdirSync(PRINTS_DIRECTORY, { recursive: true })

const VIEWPORTS = {
  desktop: { height: 900, width: 1440 },
  mobile: { height: 844, width: 375 },
} as const
const THEMES = ['light', 'dark'] as const

const CLIENT_ID = '00000000-0000-4000-8000-000000000f31'
const TAX_ID = '11222333000144'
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

const STOP_XML = {
  clientName: 'Supermercado Boa Compra',
  clientNeedsNfeXml: true,
  clientRecipients: [
    {
      addressMasked: 'f•••@boacompra.com.br',
      contactId: '00000000-0000-4000-8000-000000000f41',
      id: '00000000-0000-4000-8000-000000000f41',
    },
    {
      addressMasked: 'r•••@boacompra.com.br',
      contactId: '00000000-0000-4000-8000-000000000f42',
      id: '00000000-0000-4000-8000-000000000f42',
    },
  ],
  effectiveRequired: true,
  required: null,
  stopId: STOP_CARD_STOP_ID,
  stopRecipients: [],
}

for (const theme of THEMES) {
  for (const [viewport, size] of Object.entries(VIEWPORTS)) {
    test(`print: ficha do cliente com o XML (${theme}, ${viewport})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.setViewportSize(VIEWPORTS.desktop)
      await mockTripWorkspaceApi({
        mode: 'all-authorized',
        page,
        permissions: ['fleet.read', 'fleet.manage'],
      })
      const client = {
        defaultServiceTimeMinutes: 30,
        deliveryFeeAmount: null,
        displayName: 'Supermercado Boa Compra',
        exceptions: [],
        id: CLIENT_ID,
        needsNfeXml: true,
        notes: '',
        requiresScheduling: false,
        status: 'active',
        taxId: TAX_ID,
        windows: [],
      }
      await page.route(/\/delivery-clients\/[^/?]+\/receiving-charge-flag$/, (route) =>
        fulfill(route, { data: null }),
      )
      await page.route(/\/delivery-clients(?:\?.*)?$/, (route) =>
        fulfill(route, { data: [client], page: { nextCursor: null } }),
      )
      await page.route(new RegExp(`/delivery-clients/${CLIENT_ID}$`, 'u'), (route) =>
        fulfill(route, { data: client }),
      )
      await page.route(/\/delivery-clients\/[^/]+\/emails(?:\?.*)?$/, (route) =>
        fulfill(route, {
          data: [
            {
              addressMasked: 'f•••@boacompra.com.br',
              createdAt: '2026-12-01T12:00:00Z',
              createdByKind: 'office',
              id: '00000000-0000-4000-8000-000000000f41',
              label: 'Financeiro',
              purpose: 'nfe_xml',
            },
            {
              addressMasked: 'r•••@boacompra.com.br',
              createdAt: '2026-12-01T12:01:00Z',
              createdByKind: 'driver',
              id: '00000000-0000-4000-8000-000000000f42',
              label: '',
              purpose: 'nfe_xml',
            },
            {
              addressMasked: 'c•••@boacompra.com.br',
              createdAt: '2026-12-01T12:02:00Z',
              createdByKind: 'office',
              id: '00000000-0000-4000-8000-000000000f43',
              label: '',
              purpose: 'boleto',
            },
          ],
        }),
      )
      await page.route(/\/delivery-clients\/[^/]+\/whatsapp(?:\?.*)?$/, (route) =>
        fulfill(route, { data: [] }),
      )
      await loginAsLocalUser(page)
      await closeMenuWhenOpen(page)
      await navigateTo(page, '/clientes')
      await closeMenuWhenOpen(page)
      await page.setViewportSize(VIEWPORTS.desktop)
      await page.getByRole('button', { name: 'Abrir' }).first().click()
      await expect(page.getByLabel('Precisa receber o XML da nota')).toBeVisible()
      await expect(page.getByText('XML da nota').first()).toBeVisible()
      await page.setViewportSize(size)
      await closeMenuWhenOpen(page)
      await page.getByLabel('Precisa receber o XML da nota').scrollIntoViewIfNeeded()
      await page.screenshot({
        fullPage: true,
        path: resolve(PRINTS_DIRECTORY, `cliente-xml-${theme}-${viewport}.png`),
      })
    })

    for (const state of ['leitura', 'edicao'] as const) {
      test(`print: XML da parada da viagem, ${state} (${theme}, ${viewport})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme })
        await page.setViewportSize(size)
        await mockTripWorkspaceApi({
          mode: 'stop-card-states',
          page,
          permissions: ['fleet.read', 'trip.manage', 'trip.report-on-behalf'],
        })
        await page.route(/\/trips\/[^/]+\/nfe-xml-stops(?:\?.*)?$/, (route) =>
          fulfill(route, { data: [STOP_XML] }),
        )
        await loginAsLocalUser(page)
        await closeMenuWhenOpen(page)
        await navigateTo(page, `/trips/${TRIP_ID}`)
        await closeMenuWhenOpen(page)
        const block = page.getByRole('region', { name: 'XML da nota ao cliente' }).first()
        await expect(block).toBeVisible()
        if (state === 'edicao') {
          await block.getByRole('button', { name: 'Editar' }).click()
          await expect(block.getByText('E-mails que recebem o XML')).toBeVisible()
        }
        await block.scrollIntoViewIfNeeded()
        await page.screenshot({
          fullPage: false,
          path: resolve(PRINTS_DIRECTORY, `parada-xml-${state}-${theme}-${viewport}.png`),
        })
      })
    }
  }
}
