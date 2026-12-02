/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2 (D8): o envio do XML da nota ao cliente na linha do tempo da viagem — enviado, na fila
 * e não enviado com motivo, ao lado de eventos que já existiam. Prints da revisão (1440 e 375, claro
 * e escuro). Fora do smoke da CI: roda com `PLAYWRIGHT_TEST_MATCH`.
 */
import { mkdirSync } from 'node:fs'

import { expect, type Page, test } from '@playwright/test'

import { loginAsLocalUser } from './authenticated-smoke.helper'
import { mockTripWorkspaceApi, TRIP_ID } from './trip-smoke.helper'

const PRINTS_DIRECTORY = new URL('../../../specs/349-xml-ao-cliente/prints/', import.meta.url)
mkdirSync(PRINTS_DIRECTORY, { recursive: true })

const VIEWPORTS = {
  desktop: { height: 900, width: 1440 },
  mobile: { height: 812, width: 375 },
} as const

const DOCUMENT = { id: '00000000-0000-4000-8000-000000000701', number: '456', series: '1' }

function item(input: Readonly<{ extra?: object; id: string; kind: string; occurredAt: string }>) {
  return {
    actorName: 'Marina Alves',
    channel: 'backoffice',
    closeReason: null,
    document: DOCUMENT,
    fromStatus: null,
    id: input.id,
    kind: input.kind,
    location: null,
    locationState: null,
    occurrence: null,
    occurredAt: input.occurredAt,
    onBehalfOfDriverName: null,
    recordedAt: null,
    returnReason: null,
    stop: { id: '00000000-0000-4000-8000-000000000702', sequence: 1 },
    toStatus: null,
    ...input.extra,
  }
}

const ITEMS = [
  item({
    extra: {
      nfeXmlDelivery: {
        addressMasked: 'c***@c***.com.br',
        reason: null,
        status: 'sent',
      },
    },
    id: 'xml-3',
    kind: 'document.nfe_xml_sent',
    occurredAt: '2026-12-01T12:20:00.000Z',
  }),
  item({
    extra: {
      nfeXmlDelivery: { addressMasked: 'f***@c***.com.br', reason: null, status: 'queued' },
    },
    id: 'xml-2',
    kind: 'document.nfe_xml_sent',
    occurredAt: '2026-12-01T12:15:00.000Z',
  }),
  item({
    extra: {
      actorName: null,
      channel: null,
      isSystemActor: true,
      nfeXmlDelivery: { addressMasked: null, reason: 'no_recipient', status: 'skipped' },
    },
    id: 'xml-1',
    kind: 'document.nfe_xml_sent',
    occurredAt: '2026-12-01T12:10:00.000Z',
  }),
  item({ id: 'evt-2', kind: 'document.delivered', occurredAt: '2026-12-01T12:05:00.000Z' }),
  item({ id: 'evt-1', kind: 'trip.dispatched', occurredAt: '2026-12-01T11:00:00.000Z' }),
]

async function mockTimeline(page: Page): Promise<void> {
  const headers = {
    'access-control-allow-headers': 'Authorization, Content-Type, Idempotency-Key',
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-origin': '*',
  }
  await page.route(/\/trips\/[^/]+\/timeline(?:\?.*)?$/, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ headers, status: 204 })
      return
    }
    await route.fulfill({
      body: JSON.stringify({ data: { items: ITEMS, nextCursor: null } }),
      contentType: 'application/json',
      headers,
      status: 200,
    })
  })
}

for (const viewport of ['desktop', 'mobile'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`XML ao cliente na linha do tempo — ${viewport} ${theme}`, async ({ page }) => {
      await page.setViewportSize(VIEWPORTS[viewport])
      await page.emulateMedia({ colorScheme: theme })
      await mockTripWorkspaceApi({
        mode: 'all-authorized',
        page,
        permissions: ['fleet.read', 'trip.manage', 'trip.report-on-behalf'],
      })
      await mockTimeline(page)
      await loginAsLocalUser(page)
      await page.evaluate((tripId) => {
        window.history.pushState({}, '', `/trips/${tripId}`)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }, TRIP_ID)

      const section = page.getByRole('region', { name: 'Linha do tempo' })
      await expect(section).toBeVisible()
      await expect(section.getByText('Nota 456/1: XML enviado para c***@c***.com.br')).toBeVisible()
      await section.scrollIntoViewIfNeeded()
      await page.screenshot({
        fullPage: true,
        path: new URL(`timeline-xml-${viewport}-${theme}.png`, PRINTS_DIRECTORY).pathname,
      })
    })
  }
}
