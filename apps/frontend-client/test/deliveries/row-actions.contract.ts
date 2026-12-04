/* Copyright (c) 2026 Ada Technology. MIT License. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { describe, expect, test } from 'bun:test'

import { ICON_PATHS } from '../../src/components/ui/icon'
import {
  type DeliveryColumn,
  DeliveryTable,
} from '../../src/modules/deliveries/DeliveryTable.component'
import { AutoRefreshBar } from '../../src/modules/shared/AutoRefreshBar.component'
import type { PortalClient } from '../../src/modules/shared/portalClient.service'
import type { Delivery } from '../../src/modules/shared/portal.types'

const ACCESS_KEY = `3526${'1'.repeat(40)}`

const DELIVERY: Delivery = {
  accessKey: ACCESS_KEY,
  deliveredAt: null,
  destinationCity: 'Franca',
  destinationPoint: null,
  destinationState: 'SP',
  estimatedArrivalAt: null,
  issuedAt: '2026-11-30T09:00:00.000Z',
  lastEvent: null,
  loadedAt: null,
  number: '48213',
  recipientName: 'Atacado Dois Irmãos',
  returnReason: null,
  separationStatus: null,
  series: '1',
  totalValue: '',
  tripStatus: null,
}

function renderTable(openKey: string | null): string {
  const queryClient = new QueryClient()
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(DeliveryTable, {
        client: {} as PortalClient,
        deliveries: [DELIVERY],
        hidden: new Set<DeliveryColumn>(),
        now: new Date('2026-12-01T12:00:00Z'),
        onToggle: () => undefined,
        openKey,
        times: null,
      }),
    ),
  )
}

function actionButton(html: string): string {
  const match = /<button[^>]*aria-expanded[^>]*>.*?<\/button>/s.exec(html)
  if (match === null) throw new Error('EXPECTED_ACTION_BUTTON')
  return match[0]
}

function renderBar(): string {
  // O hook lê `document.visibilityState` no primeiro render; o teste roda sem DOM.
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { visibilityState: 'visible' },
  })
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(AutoRefreshBar, { isPaused: false, queryKey: ['deliveries'] }),
    ),
  )
}

describe('o botão da linha da nota (spec 354 T6.13)', () => {
  test('fechada: pino de mapa, "Ver" e aria-expanded falso', () => {
    const button = actionButton(renderTable(null))

    expect(button).toContain('aria-expanded="false"')
    expect(button).toContain('>Ver<')
    expect(button).toContain(ICON_PATHS['map-pin'][0] ?? 'missing')
    expect(button).not.toContain(ICON_PATHS.close[0] ?? 'missing')
  })

  test('aberta: o ícone vira "fechar", o rótulo "Fechar" e aria-expanded verdadeiro', () => {
    const button = actionButton(renderTable(ACCESS_KEY))

    expect(button).toContain('aria-expanded="true"')
    expect(button).toContain('>Fechar<')
    expect(button).toContain(ICON_PATHS.close[0] ?? 'missing')
    expect(button).not.toContain(ICON_PATHS['map-pin'][0] ?? 'missing')
  })
})

describe('o botão "Atualizar agora" (spec 354 T6.14)', () => {
  test('traz o ícone de atualizar e o rótulo, sem girar quando nada carrega', () => {
    const html = renderBar()
    Reflect.deleteProperty(globalThis, 'document')

    expect(html).toContain(ICON_PATHS.refresh[0] ?? 'missing')
    expect(html).toContain('Atualizar agora')
    expect(html).not.toContain('auto-refresh__icon--spinning')
  })
})
