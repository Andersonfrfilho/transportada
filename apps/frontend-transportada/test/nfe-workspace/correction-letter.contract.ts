/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import englishLocale from '../../src/modules/nfe-workspace/locales/nfeWorkspace.en.locale.json'
import locale from '../../src/modules/nfe-workspace/locales/nfeWorkspace.locale.json'
import {
  openPendingTab,
  saveBlobAsFile,
  showBlobInPendingTab,
} from '../../src/modules/nfe-workspace/shared/nfeBlobDelivery.service'
import { createNfeCorrectionLetterClient } from '../../src/modules/nfe-workspace/shared/nfeCorrectionLetterClient.service'
import { createNfeWorkspaceClient } from '../../src/modules/nfe-workspace/shared/nfeWorkspaceClient.service'
import { DOCUMENT_LIST_PAGE, SYNTHETIC_ACCESS_TOKEN } from './nfe-workspace.fixture'

const APPLICATION_ROOT = new URL('../..', import.meta.url)
const TABLE_PATH = 'src/modules/nfe-workspace/components/NfeDocumentTable.component.tsx'
const DIALOG_PATH = 'src/modules/nfe-workspace/components/NfeCorrectionLetterDialog.component.tsx'

function readApplicationFile(filePath: string): Promise<string> {
  return Bun.file(new URL(filePath, APPLICATION_ROOT)).text()
}

const SUMMARY = {
  correctionText: 'Corrigir o endereço do destinatário.',
  occurredAt: '2026-12-01T13:30:00.000Z',
  protocol: '135260000000001',
  registeredAt: '2026-12-01T13:30:05.000Z',
  sequence: 2,
}

function buildClient(respond: (request: Request) => Response) {
  const requests: Request[] = []
  const client = createNfeCorrectionLetterClient({
    apiUrl: 'https://api.example.test',
    fetch: (input) => {
      const request = input as Request
      requests.push(request)
      return Promise.resolve(respond(request))
    },
    getAccessToken: () => Promise.resolve(SYNTHETIC_ACCESS_TOKEN),
  })
  return { client, requests }
}

describe('carta de correção na lista de NF-e (spec 350 T2.1)', () => {
  test('lê o resumo no envelope data, autenticado', async () => {
    const { client, requests } = buildClient(() => Response.json({ data: SUMMARY }))

    const summary = await client.readSummary({ documentId: 'document-1' })

    expect(summary.sequence).toBe(2)
    expect(summary.protocol).toBe('135260000000001')
    expect(requests[0]?.url).toBe(
      'https://api.example.test/nfe-documents/document-1/correction-letter',
    )
    expect(requests[0]?.headers.get('authorization')).toBe(`Bearer ${SYNTHETIC_ACCESS_TOKEN}`)
  })

  test('protocolo e texto nulos são aceitos; corpo fora do formato é recusado', async () => {
    const nullable = buildClient(() =>
      Response.json({ data: { ...SUMMARY, correctionText: null, protocol: null } }),
    )
    expect((await nullable.client.readSummary({ documentId: 'd' })).protocol).toBeNull()

    const invalid = buildClient(() => Response.json({ data: { sequence: 'x' } }))
    expect(invalid.client.readSummary({ documentId: 'd' })).rejects.toThrow(
      'NFE_CORRECTION_LETTER_RESPONSE_INVALID',
    )
  })

  test('404 devolve o código do envelope de erro', () => {
    const { client } = buildClient(() =>
      Response.json({ error: { code: 'NFE_CORRECTION_LETTER_NOT_FOUND' } }, { status: 404 }),
    )

    expect(client.readSummary({ documentId: 'd' })).rejects.toThrow(
      'NFE_CORRECTION_LETTER_NOT_FOUND',
    )
  })

  test('PDF e XML chamam os caminhos certos e devolvem o blob', async () => {
    const { client, requests } = buildClient(() => new Response('bytes', { status: 200 }))

    const pdf = await client.downloadPdf({ documentId: 'document-1' })
    const xml = await client.downloadXml({ documentId: 'document-1' })

    expect(await pdf.text()).toBe('bytes')
    expect(await xml.text()).toBe('bytes')
    expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
      '/nfe-documents/document-1/correction-letter/pdf',
      '/nfe-documents/document-1/correction-letter/xml',
    ])
  })

  test('a listagem aceita a nota com carta, sem carta e sem o campo (API anterior)', async () => {
    const item = DOCUMENT_LIST_PAGE.items[0]
    const client = createNfeWorkspaceClient({
      apiUrl: 'https://api.example.test',
      fetch: () =>
        Promise.resolve(
          Response.json({
            data: [
              {
                ...item,
                correctionLetter: { occurredAt: SUMMARY.occurredAt, sequence: 1 },
                id: 'a',
              },
              { ...item, correctionLetter: null, id: 'b' },
              { ...item, id: 'c' },
            ],
            page: { nextCursor: null },
          }),
        ),
      getAccessToken: () => Promise.resolve(SYNTHETIC_ACCESS_TOKEN),
    })

    const page = await client.listDocuments({ cursor: null, limit: 20 })

    expect(page.items[0]?.correctionLetter?.sequence).toBe(1)
    expect(page.items[1]?.correctionLetter).toBeNull()
    expect(page.items[2]?.correctionLetter ?? null).toBeNull()
  })

  test('a listagem recusa carta fora do formato', () => {
    const client = createNfeWorkspaceClient({
      apiUrl: 'https://api.example.test',
      fetch: () =>
        Promise.resolve(
          Response.json({
            data: [{ ...DOCUMENT_LIST_PAGE.items[0], correctionLetter: { sequence: 'x' } }],
            page: { nextCursor: null },
          }),
        ),
      getAccessToken: () => Promise.resolve(SYNTHETIC_ACCESS_TOKEN),
    })

    expect(client.listDocuments({ cursor: null, limit: 20 })).rejects.toThrow()
  })

  test('o ícone só aparece quando há carta, com tooltip e rótulo acessível', async () => {
    const table = await readApplicationFile(TABLE_PATH)

    expect(table).toContain('(document.correctionLetter ?? null) !== null')
    expect(table).toContain("<Tooltip label={t('documents.correctionLetterButton')}>")
    expect(table).toContain("aria-label={t('documents.correctionLetterButton')}")
    expect(table).toContain('<NfeCorrectionLetterDialog controller={correctionLetter} />')
  })

  test('o diálogo mostra o resumo, as duas ações e os estados de carga e erro', async () => {
    const dialog = await readApplicationFile(DIALOG_PATH)

    expect(dialog).toContain('titleWithSequence')
    expect(dialog).toContain('summary.correctionText')
    expect(dialog).toContain('summary.protocol')
    expect(dialog).toContain("runAction('pdf')")
    expect(dialog).toContain("runAction('xml')")
    expect(dialog).toContain('SkeletonGroup')
    expect(dialog).toContain('role="alert"')
    expect(dialog).toContain('NFE_CORRECTION_LETTER_ERROR.NOT_FOUND')
    expect(dialog).not.toContain('style=')
  })

  test('pt-BR e en declaram as mesmas chaves da carta', () => {
    expect(Object.keys(englishLocale.documents.correctionLetter).sort()).toEqual(
      Object.keys(locale.documents.correctionLetter).sort(),
    )
    expect(locale.documents.correctionLetter.notFound.length).toBeGreaterThan(0)
    expect(englishLocale.documents.correctionLetterButton.length).toBeGreaterThan(0)
  })

  test('abre a aba em branco no clique e só depois aponta para o PDF, revogando em 60 s', () => {
    const tab = { close: () => undefined, location: { href: 'about:blank' }, opener: {} }
    expect(openPendingTab(() => tab)).toBe(tab)
    expect(openPendingTab(() => null)).toBeNull()

    const scheduled: { delay: number; run: () => void }[] = []
    showBlobInPendingTab({
      blob: new Blob(['%PDF']),
      scheduleRevoke: (run, delay) => scheduled.push({ delay, run }),
      tab,
    })
    expect(tab.location.href.startsWith('blob:')).toBe(true)
    expect(tab.opener).toBeNull()
    expect(scheduled.map((item) => item.delay)).toEqual([60_000])
  })

  test('o hook abre a aba antes do await, fecha em falha e cai para download com aviso se bloqueada', async () => {
    const hook = await readApplicationFile(
      'src/modules/nfe-workspace/hooks/useNfeCorrectionLetterDialog.hook.ts',
    )
    expect(hook.indexOf('openPendingTab()')).toBeLessThan(hook.indexOf('await client.downloadPdf'))
    expect(hook).toContain('pendingTab?.close()')
    expect(hook).toContain('setPopupBlocked(true)')
    expect(hook.indexOf('setPopupBlocked(true)')).toBeLessThan(
      hook.indexOf(
        'saveBlobAsFile({ blob, fileName: `cce-${target.accessKey}-${query.data.sequence}.pdf`',
      ),
    )
    expect(await readApplicationFile(DIALOG_PATH)).toContain(
      'documents.correctionLetter.popupBlocked',
    )
    expect(locale.documents.correctionLetter.popupBlocked.length).toBeGreaterThan(0)
  })

  test('o download do arquivo só revoga o blob depois do prazo', () => {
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
      saveBlobAsFile({
        blob: new Blob(['x']),
        fileName: 'cce.xml',
        scheduleRevoke: (run, delay) => scheduled.push({ delay, run }),
      })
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
