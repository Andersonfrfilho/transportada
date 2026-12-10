/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Lote de CT-e já faturado: o botão "Gerar fatura" vira "Baixar fatura" (uma fatura) ou um botão por
 * fatura (várias). Prints da revisão de design em tema claro/escuro, desktop (1440) e celular (375).
 * Fora do smoke da CI: rodar com `PLAYWRIGHT_TEST_MATCH=spec-fatura-lote-prints.smoke.spec.ts`.
 */
import { resolve } from 'node:path'

import { expect, test } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockCteBatchWorkspaceApi } from './cte-batch-smoke.helper'

test.use({ serviceWorkers: 'block' })

const PRINTS_DIRECTORY =
  process.env.FATURA_LOTE_PRINTS_DIRECTORY ?? resolve(process.cwd(), '../../tmp/fatura-lote-prints')
const VIEWPORTS = [
  ['desktop', { height: 900, width: 1440 }],
  ['mobile', { height: 844, width: 375 }],
] as const
const THEMES = ['light', 'dark'] as const
const SCENARIOS = [
  ['pendente', [], false],
  ['uma-fatura', [{ id: '00000000-0000-4000-8000-0000000005b1', number: '17' }], false],
  ['parcial', [{ id: '00000000-0000-4000-8000-0000000005b1', number: '17' }], true],
  [
    'duas-faturas',
    [
      { id: '00000000-0000-4000-8000-0000000005b1', number: '17' },
      { id: '00000000-0000-4000-8000-0000000005b2', number: '18' },
    ],
    false,
  ],
] as const

for (const theme of THEMES) {
  for (const [viewport, size] of VIEWPORTS) {
    for (const [scenario, invoices, hasUnbilledCtes] of SCENARIOS) {
      test(`print: lote ${scenario} (${theme}, ${viewport})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme })
        await page.setViewportSize(size)
        const api = await mockCteBatchWorkspaceApi({
          initialStatus: 'done',
          documentDelayMs: 1500,
          hasUnbilledCtes,
          invoices,
          page,
          permissions: ['cte.manage', 'cte.submit', 'billing.create'] as never,
        })
        await page.addInitScript(() =>
          sessionStorage.setItem('transportada.workspace', 'cte-batch'),
        )
        await loginAsLocalUser(page)
        await page.getByRole('tab', { name: /^Lotes/u }).click()
        const row = page.getByRole('row', { name: /Lote CT-e julho/u })
        await expect(row).toBeVisible()
        if (invoices.length === 0) {
          await expect(row.getByRole('button', { name: 'Gerar fatura' })).toBeVisible()
          await expect(row.getByRole('button', { name: /Baixar fatura/u })).toHaveCount(0)
        } else {
          await expect(row.getByRole('button', { name: 'Gerar fatura' })).toHaveCount(
            hasUnbilledCtes ? 1 : 0,
          )
          await expect(row.getByRole('button', { name: /Baixar fatura/u })).toHaveCount(
            invoices.length,
          )
        }
        // No celular a tabela rola na horizontal: mostra a coluna de ações, que é o que muda.
        await row.getByRole('button', { name: /Ver CT-es/u }).scrollIntoViewIfNeeded()
        await page.screenshot({
          fullPage: true,
          path: resolve(PRINTS_DIRECTORY, `lote-${scenario}-${theme}-${viewport}.png`),
        })
        if (scenario === 'parcial') {
          // Painel de itens do lote aberto: a mesma ação aparece no cabeçalho do painel.
          await row.getByRole('button', { name: /Ver CT-es/u }).click()
          await expect(
            page.getByRole('heading', { name: /CT-es do lote|Lote CT-e julho/u }).last(),
          ).toBeVisible()
          await page.screenshot({
            fullPage: true,
            path: resolve(PRINTS_DIRECTORY, `painel-${scenario}-${theme}-${viewport}.png`),
          })
        }
        if (invoices.length > 0) {
          const popup = page.waitForEvent('popup')
          await row
            .getByRole('button', { name: /Baixar fatura/u })
            .first()
            .click()
          // Estado de carregamento: o botão vira "Gerando..." e os demais ficam desabilitados.
          await expect(row.getByRole('button', { name: 'Gerando...' })).toBeVisible()
          await page.screenshot({
            fullPage: true,
            path: resolve(PRINTS_DIRECTORY, `gerando-${scenario}-${theme}-${viewport}.png`),
          })
          await popup
          expect(api.documentRequests()).toHaveLength(1)
          expect(api.documentRequests()[0]).toContain(invoices[0]?.id ?? "")
        }
        expect(api.failures()).toEqual([])
      })
    }
  }
}
