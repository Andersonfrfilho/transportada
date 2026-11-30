/* Copyright (c) 2026 Ada Technology. MIT License. */
import { resolve } from 'node:path'

import { expect, test } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockFleetWorkspaceApi } from './fleet-smoke.helper'
import { DRIVER_DETAIL } from './fleet/fleet.fixture'

/**
 * Prints da nota do motorista com muitas penalidades (resumo + dias recolhidos). Fora do smoke da CI:
 * `PLAYWRIGHT_TEST_MATCH=driver-score-penalties-prints.smoke.spec.ts PRINTS_DIRECTORY=<pasta>`.
 */
const PRINTS_DIRECTORY = process.env.PRINTS_DIRECTORY ?? resolve(process.cwd(), '../../tmp/prints')
const DRIVER_ID = '00000000-0000-4000-8000-000000000943'
const VIEWPORTS = {
  desktop: { height: 900, width: 1440 },
  mobile: { height: 800, width: 375 },
} as const

const DAYS = ['23', '19', '18', '16', '13', '11', '09', '06'] as const
const PENALTIES = DAYS.flatMap((day, dayIndex) =>
  Array.from({ length: dayIndex === 0 ? 6 : 4 }, (_, index) => ({
    deliveredAt: `2026-11-${day}T15:00:00.000Z`,
    documentNumber: `${931000 + dayIndex * 10 + index}`,
    expiresAt: `2027-02-${day}T15:00:00.000Z`,
    points: 5,
    reason: 'late_proof',
    tripDocumentId: `00000000-0000-4000-8000-0000000${dayIndex}${index}0`,
  })),
).concat([
  {
    deliveredAt: '2026-11-10T15:00:00.000Z',
    documentNumber: '926797',
    expiresAt: '2027-02-08T15:00:00.000Z',
    points: 10,
    reason: 'missing_proof',
    tripDocumentId: '00000000-0000-4000-8000-000000000999',
  },
])

for (const theme of ['dark', 'light'] as const) {
  for (const [device, viewport] of Object.entries(VIEWPORTS)) {
    test(`ficha com muitas penalidades (${theme}, ${device})`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await page.emulateMedia({ colorScheme: theme })
      await page.addInitScript(() => sessionStorage.setItem('transportada.workspace', 'fleet'))
      await mockFleetWorkspaceApi({ page, permissions: ['fleet.read', 'fleet.manage'] })
      const driver = { ...DRIVER_DETAIL, id: DRIVER_ID, name: 'Carlos Atrasado', score: 0 }
      await page.route(/\/fleet\/drivers(?:\?.*)?$/, async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, status: 204 })
          return
        }
        await route.fulfill({
          body: JSON.stringify({ data: [driver], page: { nextCursor: null } }),
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
        })
      })
      await page.route(/\/fleet\/drivers\/[^/]+\/score$/, async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, status: 204 })
          return
        }
        await route.fulfill({
          body: JSON.stringify({ data: { penalties: PENALTIES, score: 0 } }),
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
        })
      })
      await loginAsLocalUser(page)
      await page.getByRole('tab', { name: 'Motoristas' }).click()
      await page
        .getByRole('row', { name: /Carlos Atrasado/u })
        .getByRole('button', { name: 'Editar' })
        .click()
      await page.screenshot({ path: resolve(PRINTS_DIRECTORY, `aba-dados-${device}-${theme}.png`) })
      await page.getByRole('tab', { name: 'Nota' }).click()
      const section = page.locator('fieldset', { hasText: 'Penalidades vigentes' })
      await expect(
        section.getByText(/Foto fora do prazo ou longe do local · 34 notas/u),
      ).toBeVisible()
      await section.locator('summary').first().click()
      await section.scrollIntoViewIfNeeded()
      await section.screenshot({ path: resolve(PRINTS_DIRECTORY, `nota-${device}-${theme}.png`) })
      await page
        .getByRole('tablist', { name: 'Seções da ficha do motorista' })
        .scrollIntoViewIfNeeded()
      await page.screenshot({ path: resolve(PRINTS_DIRECTORY, `aba-nota-${device}-${theme}.png`) })
    })
  }
}
