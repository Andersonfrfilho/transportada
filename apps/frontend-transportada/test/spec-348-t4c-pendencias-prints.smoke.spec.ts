/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T4c: o print da linha "a contratante pediu outro endereço" em /pendencias, claro/escuro,
 * 1440 e 375 — confirmável, bloqueada pela carga embarcada e sem viagem. Fora do smoke da CI: roda com
 * `PLAYWRIGHT_TEST_MATCH=spec-348-t4c-pendencias-prints.smoke.spec.ts` (e `PRINTS_DIRECTORY` para
 * gravar noutro lugar).
 */
import { resolve } from 'node:path'

import { expect, test } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockFleetWorkspaceApi } from './fleet-smoke.helper'

const PRINTS_DIRECTORY =
  process.env.PRINTS_DIRECTORY ?? resolve(process.cwd(), '../../specs/348-portal-entregas/prints')
const VIEWPORTS = [
  { height: 900, label: 'desktop', width: 1440 },
  { height: 844, label: 'mobile', width: 375 },
] as const
const THEMES = ['dark', 'light'] as const

function item(index: number, details: Record<string, unknown>) {
  return {
    details: {
      blockReason: null,
      confirmable: 'true',
      documentNumber: `4811${index}`,
      documentSeries: '1',
      reason: 'Loja mudou de endereço',
      requestedAt: '2026-12-01T12:30:00.000Z',
      requesterName: 'Padaria Real',
      tripId: '00000000-0000-4000-8000-000000000601',
      ...details,
    },
    entityId: `00000000-0000-4000-8000-00000000097${index}`,
    entityType: 'addressChangeRequest',
    kind: 'contractorAddressChangeRequested',
    label: 'Av. Dr. Pedro Rosa, 120 - Centro, Sertãozinho/SP · CEP 14160-000',
  }
}

const ITEMS = [
  item(1, {}),
  item(2, { blockReason: 'loaded', confirmable: 'false' }),
  item(3, { blockReason: 'not_in_trip', confirmable: 'false', reason: null, tripId: null }),
]

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test(`print do pedido de endereço em pendências — ${theme}-${viewport.label}`, async ({
      page,
    }) => {
      await page.setViewportSize({ height: viewport.height, width: viewport.width })
      await page.emulateMedia({ colorScheme: theme })
      await page.addInitScript(() => sessionStorage.setItem('transportada.workspace', 'pendencias'))
      await mockFleetWorkspaceApi({ page, permissions: ['fleet.read', 'trip.manage'] })
      await page.route(/\/pending-items(?:\?.*)?$/, async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({
            headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
            status: 204,
          })
          return
        }
        await route.fulfill({
          body: JSON.stringify({ data: ITEMS, page: { nextCursor: null } }),
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
        })
      })
      await loginAsLocalUser(page)

      const list = page.locator('main ul').first()
      await expect(list.getByRole('button', { name: 'Confirmar e aplicar' })).toHaveCount(1)
      await expect(list.getByRole('button', { name: 'Recusar' })).toHaveCount(3)
      await page.mouse.move(0, 0)
      await list.screenshot({
        animations: 'disabled',
        path: resolve(PRINTS_DIRECTORY, `pendencias-${theme}-${viewport.label}.png`),
      })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0)
    })
  }
}
