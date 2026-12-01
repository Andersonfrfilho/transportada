/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T9 (D25): prints da revisão de design (`web.md` §15) da seção "Acesso ao portal" na ficha
 * da contratante, em tema claro e escuro, no desktop (1440) e no celular (390), com os contatos da
 * contratante logo acima para a comparação lado a lado. Fora do smoke da CI: rodar com
 * `PLAYWRIGHT_TEST_MATCH=spec-348-acesso-portal-prints.smoke.spec.ts`.
 */
import { resolve } from 'node:path'

import { expect, test, type Page, type Route } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockTripWorkspaceApi } from './trip-smoke.helper'

test.use({
  serviceWorkers: 'block',
  ...(process.env.PRINTS_CHROME_PATH === undefined
    ? {}
    : { launchOptions: { executablePath: process.env.PRINTS_CHROME_PATH } }),
})

const PRINTS_DIRECTORY =
  process.env.SPEC_348_PRINTS_DIRECTORY ??
  resolve(process.cwd(), '../../tmp/spec-348-acesso-portal-prints')
const VIEWPORTS = {
  desktop: { height: 900, width: 1440 },
  mobile: { height: 844, width: 390 },
} as const
const THEMES = ['light', 'dark'] as const
const CONTRACTOR_ID = '00000000-0000-4000-8000-000000348001'
const CORS = {
  'access-control-allow-headers': 'Authorization, Content-Type, Idempotency-Key',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-origin': '*',
}

const CONTRACTOR = {
  closingPeriod: 'monthly',
  displayName: 'Padaria Real',
  id: CONTRACTOR_ID,
  notes: '',
  portalConversationEnabled: true,
  reportEmail: '',
  status: 'active',
  taxId: '11222333000181',
}

const ACCOUNTS = [
  {
    contractorId: CONTRACTOR_ID,
    conversationEnabled: true,
    email: 'marina@padariareal.example',
    id: '00000000-0000-4000-8000-000000348011',
    invitationExpiresAt: null,
    membershipId: '00000000-0000-4000-8000-000000348012',
    name: 'Marina Duarte',
    phone: '16999990001',
    status: 'active',
    userId: '00000000-0000-4000-8000-000000348013',
  },
  {
    contractorId: CONTRACTOR_ID,
    conversationEnabled: false,
    email: 'paulo@padariareal.example',
    id: '00000000-0000-4000-8000-000000348021',
    invitationExpiresAt: '2026-12-08T12:00:00.000Z',
    membershipId: '00000000-0000-4000-8000-000000348022',
    name: 'Paulo Reis',
    phone: '16999990002',
    status: 'invited',
    userId: '00000000-0000-4000-8000-000000348023',
  },
]

const CONTACTS = [
  {
    canDecide: true,
    contractorId: CONTRACTOR_ID,
    email: 'compras@padariareal.example',
    id: '00000000-0000-4000-8000-000000348031',
    name: 'Marina Duarte',
    occurrenceStages: ['delivery', 'stop'],
    phone: '5516999990001',
    preferredChannel: 'email',
    receivesOccurrences: true,
    roleLabel: 'Compras',
    status: 'active',
    types: ['occurrences'],
    whatsappOptInAt: null,
    whatsappOptInByUserId: null,
  },
]

async function fulfill(route: Route, body: unknown, status = 200): Promise<void> {
  if (route.request().method() === 'OPTIONS') {
    await route.fulfill({ headers: CORS, status: 204 })
    return
  }
  await route.fulfill({
    body: JSON.stringify(body),
    contentType: 'application/json',
    headers: CORS,
    status,
  })
}

async function closeMenuWhenOpen(page: Page): Promise<void> {
  await page.waitForTimeout(600)
  const close = page.getByRole('button', { name: 'Fechar menu' })
  if (await close.isVisible()) await close.dispatchEvent('click')
  await page.waitForTimeout(400)
}

async function openFicha(page: Page): Promise<void> {
  await mockTripWorkspaceApi({
    mode: 'all-authorized',
    page,
    permissions: ['settings.manage', 'users.manage'],
  })
  await page.route(/\/contractors\/[^?]+/, (route) => fulfill(route, { data: null }))
  await page.route(/\/contractors(?:\?.*)?$/, (route) =>
    fulfill(route, { data: [CONTRACTOR], page: { nextCursor: null } }),
  )
  await page.route(/\/contractors\/[^/]+\/contacts$/, (route) => fulfill(route, { data: CONTACTS }))
  await page.route(/\/contractors\/[^/]+\/portal-users$/, (route) =>
    fulfill(route, { data: ACCOUNTS }),
  )
  await loginAsLocalUser(page)
  await closeMenuWhenOpen(page)
  await page.evaluate(() => {
    window.history.pushState({}, '', '/clientes?tab=contractors')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await closeMenuWhenOpen(page)
  await page.getByRole('button', { name: /Abrir/u }).first().click()
  await expect(page.getByRole('heading', { level: 2, name: 'Acesso ao portal' })).toBeVisible()
}

function accessSection(page: Page) {
  return page.getByRole('region', { exact: true, name: 'Acesso ao portal' })
}

for (const theme of THEMES) {
  for (const [viewport, size] of Object.entries(VIEWPORTS)) {
    test(`print: acesso ao portal na ficha (${theme}, ${viewport})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.setViewportSize(VIEWPORTS.desktop)
      await openFicha(page)
      await page.setViewportSize(size)
      await closeMenuWhenOpen(page)
      const section = accessSection(page)
      await expect(section.getByText('Marina Duarte')).toBeVisible()
      await expect(section.getByText('O convite vale até')).toBeVisible()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
      await section.screenshot({
        path: resolve(PRINTS_DIRECTORY, `acesso-portal-${theme}-${viewport}.png`),
      })
      /** O vizinho de cima na mesma ficha: a régua da revisão (campo com campo, botão com botão). */
      await page.getByRole('region', { exact: true, name: 'Contatos de ocorrência' }).screenshot({
        path: resolve(PRINTS_DIRECTORY, `vizinho-contatos-${theme}-${viewport}.png`),
      })
    })
  }
}

test('print: erros no campo e confirmação de remoção (light, desktop)', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize(VIEWPORTS.desktop)
  await openFicha(page)
  const section = accessSection(page)
  await section.getByLabel('Telefone com WhatsApp').fill('1234')
  await section.getByRole('button', { exact: true, name: 'Enviar convite' }).click()
  await expect(section.getByText('Informe o nome.')).toBeVisible()
  await expect(section.getByText('Informe um e-mail válido.')).toBeVisible()
  await section.getByRole('button', { name: 'Remover acesso' }).first().click()
  await expect(section.getByText('Remover o acesso de Marina Duarte ao portal?')).toBeVisible()
  await section.screenshot({
    path: resolve(PRINTS_DIRECTORY, 'acesso-portal-erros-light-desktop.png'),
  })
})
