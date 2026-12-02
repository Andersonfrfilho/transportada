/* Copyright (c) 2026 Ada Technology. MIT License. */
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, describe, expect, it } from 'bun:test'

import {
  DriverCorrectionLetterBadge,
  DriverCorrectionLetterEntry,
  formatCorrectionLetterDate,
  resolveCorrectionLetterErrorKey,
} from '@/modules/driver-trip/components/DriverCorrectionLetter.component'
import {
  DriverTripRequestError,
  createDriverTripClient,
} from '@/modules/driver-trip/shared/driverTripClient.service'
import {
  readCorrectionLetterSummary,
  toDriverTripSnapshot,
} from '@/modules/driver-trip/shared/driverTripResponse.validation'
import {
  openDriverPendingTab,
  shareDriverBlobs,
  showDriverBlobInPendingTab,
} from '@/modules/driver-trip/shared/driverFileShare.service'
import { saveDriverFile } from '@/modules/driver-trip/shared/driverFileSave.service'
import { i18n } from '@/modules/shared/i18n/i18n.service'

/** Spec 350 T2.2: a carta de correção na nota da parada — selo, entrada, leitura e rotas do motorista. */
const DOCUMENT_ID = '0b9a4b8e-0000-4000-8000-000000000350'
const SUMMARY = { occurredAt: '2026-12-01T17:32:00.000Z', sequence: 2 }

function textOf(html: string): string {
  return html
    .replaceAll(/<svg[\s\S]*?<\/svg>/gu, '')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim()
}

function buildClient(handler: (request: Request) => Response) {
  const seen: Request[] = []
  const client = createDriverTripClient({
    apiUrl: 'https://api.test',
    fetch: (input) => {
      const request = input as Request
      seen.push(request)
      return Promise.resolve(handler(request))
    },
    getAccessToken: () => Promise.resolve('token'),
  })
  return { client, seen }
}

afterAll(async () => {
  await i18n.changeLanguage('pt-BR')
})

describe('carta de correção na nota da parada (spec 350 T2.2)', () => {
  it('mostra o selo com nome acessível quando a nota tem carta e some sem ela', async () => {
    await i18n.changeLanguage('pt-BR')
    expect(renderToStaticMarkup(<DriverCorrectionLetterBadge summary={undefined} />)).toBe('')
    const html = renderToStaticMarkup(<DriverCorrectionLetterBadge summary={SUMMARY} />)
    expect(textOf(html)).toContain('Carta de correção')
    await i18n.changeLanguage('en')
    expect(
      textOf(renderToStaticMarkup(<DriverCorrectionLetterBadge summary={SUMMARY} />)),
    ).toContain('Correction letter')
  })

  it('oferece a entrada só com carta, com rótulo que cita a nota', async () => {
    await i18n.changeLanguage('pt-BR')
    const props = { documentId: DOCUMENT_ID, noteLabel: 'NF 17234' }
    expect(
      renderToStaticMarkup(<DriverCorrectionLetterEntry {...props} summary={undefined} />),
    ).toBe('')
    const html = renderToStaticMarkup(<DriverCorrectionLetterEntry {...props} summary={SUMMARY} />)
    expect(html).toContain('aria-label="Abrir a carta de correção da NF 17234"')
    expect(textOf(html)).toContain('Carta de correção')
  })

  it('lê a carta do retrato e tolera ausente ou malformada', () => {
    expect(readCorrectionLetterSummary(SUMMARY)).toEqual(SUMMARY)
    expect(readCorrectionLetterSummary(null)).toBeUndefined()
    expect(readCorrectionLetterSummary(undefined)).toBeUndefined()
    expect(readCorrectionLetterSummary({ sequence: '2', occurredAt: 'x' })).toBeUndefined()
    const snapshot = toDriverTripSnapshot({
      data: {
        isRegisteredDriver: true,
        trips: [
          {
            id: 'trip',
            status: 'in_transit',
            stops: [
              {
                documents: [
                  { correctionLetter: SUMMARY, id: 'a', separationStatus: 'pending' },
                  { correctionLetter: null, id: 'b', separationStatus: 'pending' },
                  { id: 'c', separationStatus: 'pending' },
                ],
                id: 's1',
                label: 'Loja',
                sequence: 1,
              },
            ],
            vehiclePlate: 'GCQ8E47',
          },
        ],
      },
    })
    const documents = snapshot.trips[0]?.stops[0]?.documents ?? []
    expect(documents.map((document) => document.correctionLetter)).toEqual([
      SUMMARY,
      undefined,
      undefined,
    ])
  })

  it('lê o detalhe na rota do motorista e valida o corpo', async () => {
    const { client, seen } = buildClient(
      () =>
        new Response(
          JSON.stringify({
            data: {
              correctionText: 'Peso corrigido',
              occurredAt: SUMMARY.occurredAt,
              protocol: '135260000000099',
              registeredAt: '2026-12-01T17:32:05.000Z',
              sequence: 2,
            },
          }),
        ),
    )
    const detail = await client.readCorrectionLetter(DOCUMENT_ID)
    expect(detail.correctionText).toBe('Peso corrigido')
    expect(detail.protocol).toBe('135260000000099')
    expect(new URL(seen[0]?.url ?? '').pathname).toBe(
      `/me/trips/current/documents/${DOCUMENT_ID}/correction-letter`,
    )
    expect(seen[0]?.headers.get('authorization')).toBe('Bearer token')

    const invalid = buildClient(() => new Response(JSON.stringify({ data: { sequence: 'x' } })))
    const failure = await invalid.client.readCorrectionLetter(DOCUMENT_ID).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(Error)
  })

  it('pede o PDF na rota do PDF e devolve os bytes com o nome do servidor', async () => {
    const { client, seen } = buildClient(
      () =>
        new Response('%PDF-1.4', {
          headers: {
            'content-disposition': 'inline; filename="cce-17234-2.pdf"',
            'content-type': 'application/pdf',
          },
        }),
    )
    const file = await client.readCorrectionLetterPdf(DOCUMENT_ID)
    expect(new URL(seen[0]?.url ?? '').pathname).toBe(
      `/me/trips/current/documents/${DOCUMENT_ID}/correction-letter/pdf`,
    )
    expect(file.fileName).toBe('cce-17234-2.pdf')
    expect(await file.blob.text()).toBe('%PDF-1.4')
  })

  it('traduz o 404 da carta, a rede e o resto em mensagens distintas', async () => {
    const { client } = buildClient(
      () =>
        new Response(JSON.stringify({ error: { code: 'NFE_CORRECTION_LETTER_NOT_FOUND' } }), {
          status: 404,
        }),
    )
    const error = await client.readCorrectionLetter(DOCUMENT_ID).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(DriverTripRequestError)
    expect(resolveCorrectionLetterErrorKey(error)).toBe('notFound')
    expect(
      resolveCorrectionLetterErrorKey(
        new DriverTripRequestError({ code: 'OFFLINE', isOffline: true }),
      ),
    ).toBe('offline')
    expect(
      resolveCorrectionLetterErrorKey(new DriverTripRequestError({ code: 'X', isOffline: false })),
    ).toBe('failed')
    await i18n.changeLanguage('pt-BR')
    expect(i18n.t('correctionLetter.error.notFound', { ns: 'driverTrip' })).toBe(
      'Esta nota não tem carta de correção.',
    )
  })

  it('formata a data em 24 h', () => {
    expect(formatCorrectionLetterDate('2026-12-01T17:32:00.000Z')).toMatch(/\d{2}:\d{2}/u)
    expect(formatCorrectionLetterDate('2026-12-01T17:32:00.000Z')).not.toMatch(/[AP]M/u)
  })

  it('compartilha o PDF pela folha do aparelho e cai para o download sem ela', async () => {
    const blob = new Blob(['%PDF'], { type: 'application/pdf' })
    const shared: ShareData[] = []
    const saved: string[] = []
    const base = { fetch: () => Promise.reject(new Error('sem rede')) }
    const withShare = await shareDriverBlobs({
      dependencies: {
        ...base,
        navigator: {
          canShare: () => true,
          share: (data) => {
            shared.push(data)
            return Promise.resolve()
          },
        },
        save: (file) => saved.push(file.fileName),
      },
      files: [{ blob, fileName: 'cce.pdf' }],
      title: 'Carta',
    })
    expect(withShare).toBe('shared')
    expect(shared[0]?.files?.[0]?.name).toBe('cce.pdf')

    const withoutShare = await shareDriverBlobs({
      dependencies: {
        ...base,
        navigator: { share: () => Promise.resolve() },
        save: (file) => saved.push(file.fileName),
      },
      files: [{ blob, fileName: 'cce.pdf' }],
      title: 'Carta',
    })
    expect(withoutShare).toBe('downloaded')
    expect(saved).toEqual(['cce.pdf'])
  })

  it('abre a aba em branco no toque e só depois aponta para o PDF, revogando em 60 s', () => {
    const tab = { close: () => undefined, location: { href: 'about:blank' }, opener: {} }
    expect(openDriverPendingTab(() => tab)).toBe(tab)
    expect(openDriverPendingTab(() => null)).toBeUndefined()

    const scheduled: { delay: number; run: () => void }[] = []
    showDriverBlobInPendingTab({
      blob: new Blob(['%PDF']),
      scheduleRevoke: (run, delay) => scheduled.push({ delay, run }),
      tab,
    })
    expect(tab.location.href.startsWith('blob:')).toBe(true)
    expect(tab.opener).toBeNull()
    expect(scheduled.map((item) => item.delay)).toEqual([60_000])
  })

  it('o clique abre a aba antes do await e fecha a aba quando a leitura falha', async () => {
    const source = await Bun.file(
      new URL(
        '../../src/modules/driver-trip/components/DriverCorrectionLetter.component.tsx',
        import.meta.url,
      ),
    ).text()
    const handleView = source.slice(source.indexOf('function handleView'))
    expect(handleView.indexOf('openDriverPendingTab()')).toBeLessThan(
      handleView.indexOf('runAction'),
    )
    expect(source).toContain('pendingTab?.close()')
    expect(source).toContain("setActionError('popupBlocked')")
    expect(handleView.indexOf("setActionError('popupBlocked')")).toBeLessThan(
      handleView.indexOf('await shareDriverBlobs'),
    )
    expect(i18n.t('correctionLetter.error.popupBlocked', { ns: 'driverTrip' })).not.toBe(
      'correctionLetter.error.popupBlocked',
    )
  })

  it('o download só revoga o blob depois do prazo', () => {
    const scheduled: { delay: number; run: () => void }[] = []
    const revoked: string[] = []
    const original = URL.revokeObjectURL.bind(URL)
    const originalDocument = globalThis.document
    const anchor = { click: () => undefined, remove: () => undefined } as Record<string, unknown>
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        body: { append: () => undefined, appendChild: () => undefined },
        createElement: () => anchor,
      },
    })
    URL.revokeObjectURL = (url: string) => void revoked.push(url)
    try {
      saveDriverFile({ blob: new Blob(['x']), fileName: 'cce.pdf' }, (run, delay) =>
        scheduled.push({ delay, run }),
      )
      expect(revoked).toEqual([])
      expect(scheduled.map((item) => item.delay)).toEqual([60_000])
      scheduled[0]?.run()
      expect(revoked).toHaveLength(1)
    } finally {
      URL.revokeObjectURL = original
      Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument })
    }
  })
})
