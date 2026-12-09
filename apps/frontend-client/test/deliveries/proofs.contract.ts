/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import { proofLabel } from '../../src/modules/deliveries/shared/deliveryProof.service'
import {
  ADVANCED_FIELD_TYPE,
  ADVANCED_OPERATORS_BY_TYPE,
  SAVED_FILTERS_MAX,
  draftToSavedAdvanced,
  removeSavedFilter,
  savedAdvancedToDraft,
  upsertSavedFilter,
  type SavedProofFilter,
  addDraftCondition,
  addDraftGroup,
  advancedFieldsAvailable,
  createEmptyDraft,
  describeAdvancedFilter,
  normalizeAdvancedFilter,
  removeDraftCondition,
  simpleFilterToDraft,
  updateDraftCondition,
  EMPTY_SIMPLE_FILTER,
} from '../../src/modules/deliveries/shared/proofExportAdvancedFilter.service'
import {
  canDownloadProofExport,
  classifyProofExportBatchFailure,
  proofExportBatchesToRequest,
  proofExportSingleBatchNotice,
  proofExportBatchLabel,
  proofExportBatchRange,
  proofExportBatchSizeOptions,
  proofExportItemBatchLabel,
  canRetryProofExport,
  hasProofExportInProgress,
  proofExportErrorMessage,
  proofExportFailureMessage,
  proofExportPeriodLabel,
  buildProofExportRunRows,
  chunkProofExportIds,
  mergeProofExportPlaceholders,
  proofExportArchiveFileName,
  sortProofExportsByBatch,
  noteNumberRangeSummary,
  parseNoteNumberRange,
  proofExportStageProgress,
} from '../../src/modules/deliveries/shared/proofExport.service'
import type { DeliveryProof, ProofExport } from '../../src/modules/shared/portal.types'
import {
  createPortalClient,
  PortalRequestError,
} from '../../src/modules/shared/portalClient.service'
import {
  toDeliveryProofs,
  toProofExport,
  toProofExportPreview,
  toProofExportLink,
  toProofExports,
} from '../../src/modules/shared/portalResponse.validation'

const ACCESS_KEY = `3526${'1'.repeat(40)}`

function recordingClient(responses: readonly Response[]) {
  const calls: { readonly authorization: string | null; readonly url: string }[] = []
  const client = createPortalClient({
    apiUrl: 'https://api.test',
    fetch: (input, init) => {
      calls.push({
        authorization: new Headers(init?.headers).get('authorization'),
        url: input instanceof Request ? input.url : input.toString(),
      })
      return Promise.resolve(responses[calls.length - 1] ?? new Response(null, { status: 500 }))
    },
    getAccessToken: () => Promise.resolve('token'),
  })
  return { calls, client }
}

describe('comprovantes de entrega no portal', () => {
  test('a lista só aceita tipo conhecido e posição inteira; o resto sai', () => {
    expect(
      toDeliveryProofs({
        data: [
          { createdAt: '2026-12-01T12:00:00Z', hasThumbnail: true, kind: 'photo', position: 1 },
          { createdAt: '2026-12-01T12:01:00Z', kind: 'signature', position: 2 },
          { createdAt: '2026-12-01T12:02:00Z', kind: 'selfie', position: 3 },
          { createdAt: '2026-12-01T12:03:00Z', kind: 'cargo', position: 0 },
          { createdAt: '', kind: 'cargo', position: 4 },
        ],
      }),
    ).toEqual([
      { createdAt: '2026-12-01T12:00:00Z', hasThumbnail: true, kind: 'photo', position: 1 },
      { createdAt: '2026-12-01T12:01:00Z', hasThumbnail: false, kind: 'signature', position: 2 },
    ])
    expect(toDeliveryProofs(null)).toEqual([])
  })

  test('lista e imagem vão pela chave de acesso, sempre com o token', async () => {
    const { calls, client } = recordingClient([
      Response.json({ data: [] }),
      new Response(new Blob([new Uint8Array([1])], { type: 'image/jpeg' })),
    ])

    await client.listDeliveryProofs(ACCESS_KEY)
    const image = await client.readDeliveryProofImage({
      accessKey: ACCESS_KEY,
      position: 2,
      size: 'thumbnail',
    })

    expect(calls.map((call) => call.url)).toEqual([
      `https://api.test/client/me/deliveries/${ACCESS_KEY}/proofs`,
      `https://api.test/client/me/deliveries/${ACCESS_KEY}/proofs/2?size=thumbnail`,
    ])
    expect(calls.every((call) => call.authorization === 'Bearer token')).toBe(true)
    expect(image.type).toBe('image/jpeg')
  })

  test('o pedido de PDF vai por POST com o período e o filtro; lista, link e retentativa pelo id', async () => {
    const view = {
      createdAt: '2026-12-03T10:00:00Z',
      expiresAt: null,
      failureCode: null,
      filter: { batch: null, batchSize: null, from: '2026-11-01', until: '2026-11-30' },
      id: 'exp-1',
      proofCount: null,
      readyAt: null,
      status: 'pending',
    }
    const methods: string[] = []
    const urls: string[] = []
    const responses = [
      Response.json({ data: view }, { status: 201 }),
      Response.json({ data: [view] }),
      Response.json({ data: { expiresAt: '2026-12-03T10:05:00Z', url: 'https://bucket.test/x' } }),
      Response.json({ data: { ...view, id: 'exp-2' } }),
    ]
    const client = createPortalClient({
      apiUrl: 'https://api.test',
      fetch: (input, init) => {
        methods.push(init?.method ?? 'GET')
        urls.push(input instanceof Request ? input.url : input.toString())
        return Promise.resolve(responses[urls.length - 1] ?? new Response(null, { status: 500 }))
      },
      getAccessToken: () => Promise.resolve('token'),
    })

    const created = await client.requestProofExport(
      { from: '2026-11-01', to: '2026-11-30' },
      { search: ' 123 ', status: 'delivered' },
    )
    const listed = await client.listProofExports()
    const link = await client.readProofExportLink('exp-1')
    const retried = await client.retryProofExport('exp-1')

    expect(methods).toEqual(['POST', 'GET', 'GET', 'POST'])
    expect(urls).toEqual([
      'https://api.test/client/me/delivery-proof-exports?from=2026-11-01&to=2026-11-30&status=delivered&q=123',
      'https://api.test/client/me/delivery-proof-exports',
      'https://api.test/client/me/delivery-proof-exports/exp-1/link',
      'https://api.test/client/me/delivery-proof-exports/exp-1/retry',
    ])
    expect(created.id).toBe('exp-1')
    expect(listed).toHaveLength(1)
    expect(link.url).toBe('https://bucket.test/x')
    expect(retried.id).toBe('exp-2')
  })

  test('a leitura do pedido descarta estado desconhecido e resposta sem link', () => {
    const base = { createdAt: '2026-12-03T10:00:00Z', filter: {}, id: 'a' }
    expect(
      toProofExports({
        data: [
          { ...base, status: 'ready' },
          { ...base, status: 'weird' },
          { ...base, id: '', status: 'ready' },
        ],
      }),
    ).toHaveLength(1)
    expect(
      toProofExport({ data: { ...base, status: 'failed', failureCode: 'PDF_TOO_LARGE' } }),
    ).toMatchObject({
      failureCode: 'PDF_TOO_LARGE',
      filter: { batch: null, batchSize: null, from: null, until: null },
      status: 'failed',
    })
    expect(toProofExport(null)).toBeNull()
    expect(toProofExportLink({ data: { url: '', expiresAt: 'x' } })).toBeNull()
  })

  test('a tela só atualiza sozinha com pedido em andamento e oferece a ação certa por estado', () => {
    const item = (status: ProofExport['status']): ProofExport => ({
      createdAt: '2026-12-03T10:00:00Z',
      expiresAt: null,
      failureCode: null,
      filter: { batch: null, batchSize: null, from: '2026-11-01', until: '2026-11-30' },
      id: status,
      proofCount: null,
      readyAt: null,
      status,
    })

    expect(hasProofExportInProgress([item('ready'), item('failed')])).toBe(false)
    expect(hasProofExportInProgress([item('ready'), item('generating')])).toBe(true)
    expect(hasProofExportInProgress([item('pending')])).toBe(true)
    expect(canDownloadProofExport(item('ready'))).toBe(true)
    expect(canDownloadProofExport(item('expired'))).toBe(false)
    expect(canRetryProofExport(item('failed'))).toBe(true)
    expect(canRetryProofExport(item('expired'))).toBe(true)
    expect(canRetryProofExport(item('ready'))).toBe(false)
    expect(proofExportPeriodLabel(item('ready'))).toBe('01/11/2026 a 30/11/2026')
    expect(
      proofExportPeriodLabel({
        ...item('ready'),
        filter: { batch: null, batchSize: null, from: null, until: null },
      }),
    ).toBe('Todo o período')
  })

  test('as mensagens de falha dizem o que houve, por código', () => {
    expect(proofExportFailureMessage('PDF_TOO_LARGE')).toContain('período menor')
    expect(proofExportFailureMessage('NO_PROOFS')).toBe(
      'Nenhum comprovante de entrega neste período.',
    )
    expect(proofExportFailureMessage('OUTRO')).toContain('Gere de novo')
    expect(proofExportFailureMessage(null)).toContain('Gere de novo')
    expect(
      proofExportErrorMessage(new PortalRequestError('CONTRACTOR_PROOF_EXPORT_TOO_LARGE', 422)),
    ).toContain('período menor')
    expect(
      proofExportErrorMessage(new PortalRequestError('CONTRACTOR_DELIVERY_PROOFS_EMPTY', 404)),
    ).toBe('Nenhum comprovante de entrega neste período.')
    expect(
      proofExportErrorMessage(
        new PortalRequestError('CONTRACTOR_PROOF_EXPORT_TOO_MANY_IN_FLIGHT', 429),
      ),
    ).toContain('3 PDFs sendo gerados')
    expect(proofExportErrorMessage(new PortalRequestError('RATE_LIMITED', 429))).toContain(
      'alguns minutos',
    )
    expect(proofExportErrorMessage(new Error('rede'))).toBe(
      'Não foi possível pedir o PDF agora. Tente de novo.',
    )
  })

  test('o rótulo numera só quando o tipo se repete', () => {
    const proofs: readonly DeliveryProof[] = [
      { createdAt: '2026-12-01T12:00:00Z', hasThumbnail: true, kind: 'photo', position: 1 },
      { createdAt: '2026-12-01T12:01:00Z', hasThumbnail: true, kind: 'signature', position: 2 },
      { createdAt: '2026-12-01T12:02:00Z', hasThumbnail: true, kind: 'photo', position: 3 },
    ]

    expect(proofs.map((proof) => proofLabel(proof, proofs))).toEqual([
      'Canhoto 1',
      'Assinatura',
      'Canhoto 2',
    ])
  })

  /** A imagem é desenhada em canvas: uma URL `blob:` na imagem exigiria abrir a CSP. */
  test('a imagem do comprovante não vira <img> nem URL de blob', () => {
    const source = readFileSync(
      new URL('../../src/modules/deliveries/ProofImage.component.tsx', import.meta.url),
      'utf8',
    )
    const list = readFileSync(
      new URL('../../src/modules/deliveries/DeliveryProofs.component.tsx', import.meta.url),
      'utf8',
    )

    for (const text of [source, list]) {
      expect(text).not.toContain('<img')
      expect(text).not.toContain('createObjectURL')
    }
    expect(source).toContain('createImageBitmap')
  })
})

describe('comprovantes em lotes (prévia, escolha e fila)', () => {
  const preview = { batchCount: 17, batchSize: 100, proofCount: 1607 }

  test('a prévia lê o total, os lotes e a amostra; resposta sem tamanho de lote não vira total inventado', () => {
    const read = toProofExportPreview({
      data: {
        batchCount: 17,
        batchSize: 100,
        maxBatchSize: 100,
        noteCount: 1607,
        proofCount: 1607,
        sample: [
          { number: '48213', proofCount: 2, recipientName: 'Casa Franca', series: '1' },
          { proofCount: 1 },
        ],
        truncated: true,
      },
    })

    expect(read).toMatchObject({ batchCount: 17, noteCount: 1607, truncated: true })
    expect(read?.sample).toEqual([
      { number: '48213', proofCount: 2, recipientName: 'Casa Franca', series: '1' },
    ])
    expect(toProofExportPreview({ data: { proofCount: 5 } })).toBeNull()
    expect(toProofExportPreview(null)).toBeNull()
  })

  test('todos os lotes ou só o escolhido, com a faixa de comprovantes de cada um', () => {
    const all = proofExportBatchesToRequest(preview, 'all')

    expect(all).toHaveLength(17)
    expect(all[16]).toEqual({ index: 17, size: 100 })
    expect(proofExportBatchesToRequest(preview, 3)).toEqual([{ index: 3, size: 100 }])
    expect(proofExportBatchesToRequest(preview, 18)).toEqual([])
    expect(proofExportBatchRange({ index: 3, size: 100 }, 1607)).toEqual({ from: 201, until: 300 })
    expect(proofExportBatchLabel({ index: 17, size: 100 }, preview)).toBe(
      'Lote 17 de 17 · comprovantes 1601 a 1607',
    )
  })

  test('os tamanhos oferecidos nunca passam do teto do PDF', () => {
    expect(proofExportBatchSizeOptions(100)).toEqual([25, 50, 100])
    expect(proofExportBatchSizeOptions(50)).toEqual([25, 50])
  })

  test('vaga cheia e excesso de pedidos esperam e repetem; qualquer outro erro para a fila', () => {
    expect(
      classifyProofExportBatchFailure({ code: 'CONTRACTOR_PROOF_EXPORT_TOO_MANY_IN_FLIGHT' }),
    ).toEqual({ kind: 'retry', reason: 'slots', waitMs: 5000 })
    expect(classifyProofExportBatchFailure({ status: 429 })).toEqual({
      kind: 'retry',
      reason: 'rate',
      waitMs: 30000,
    })
    expect(classifyProofExportBatchFailure({ code: 'CONTRACTOR_DELIVERY_PROOFS_EMPTY' })).toEqual({
      kind: 'stop',
    })
    expect(classifyProofExportBatchFailure(new Error('x'))).toEqual({ kind: 'stop' })
  })

  test('o pedido de lote aparece em "Meus PDFs" com a faixa; o pedido do filtro inteiro não leva rótulo', () => {
    const item = (batch: number | null): ProofExport => ({
      createdAt: '2026-12-03T10:00:00Z',
      expiresAt: null,
      failureCode: null,
      filter: { batch, batchSize: batch === null ? null : 100, from: null, until: null },
      id: 'x',
      proofCount: 100,
      readyAt: null,
      status: 'ready',
    })

    expect(proofExportItemBatchLabel(item(3))).toBe('Lote 3 · comprovantes 201 a 300')
    expect(proofExportItemBatchLabel(item(null))).toBeNull()
  })

  test('o pedido mostra todos os lotes, cada um com seu estado, em ordem de lote', () => {
    const exp = (id: string, status: ProofExport['status']): ProofExport => ({
      createdAt: '2026-12-08T22:37:00Z',
      expiresAt: null,
      failureCode: null,
      filter: { batch: 1, batchSize: 100, from: null, until: null },
      id,
      proofCount: 100,
      readyAt: null,
      status,
    })
    const rows = buildProofExportRunRows({
      batchIndexes: [1, 2, 3, 4, 5],
      exports: [exp('a', 'ready'), exp('b', 'generating')],
      requestedBatches: [
        { batchIndex: 2, id: 'b' },
        { batchIndex: 1, id: 'a' },
        { batchIndex: 3, id: 'c' },
      ],
      status: 'running',
      waiting: 'slots',
    })
    expect(rows.map((row) => `${row.batchIndex}:${row.label}`)).toEqual([
      '1:Pronto',
      '2:Gerando',
      '3:Pedido feito',
      '4:Aguardando vaga',
      '5:Ainda não pedido',
    ])
    const stopped = buildProofExportRunRows({
      batchIndexes: [1, 2],
      exports: [],
      requestedBatches: [{ batchIndex: 1, id: 'a' }],
      status: 'stopped',
      waiting: null,
    })
    expect(stopped.map((row) => row.label)).toEqual(['Pedido feito', 'Não pedido'])
  })

  test('os lotes ainda não pedidos entram em "Meus PDFs" na ordem de lote', () => {
    const exp = (id: string, batch: number | null): ProofExport => ({
      createdAt: '2026-12-08T22:37:00Z',
      expiresAt: null,
      failureCode: null,
      filter: { batch, batchSize: 100, from: null, until: null },
      id,
      proofCount: 100,
      readyAt: null,
      status: 'ready',
    })
    const row = (batchIndex: number) => ({
      batchIndex,
      label: 'Ainda não pedido',
      tone: 'secondary' as const,
    })
    const merged = mergeProofExportPlaceholders(
      [exp('a', 1), exp('b', 2), exp('sem', null)],
      [row(5), row(3), row(4)],
    )
    expect(
      merged.map((entry) => ('batchIndex' in entry ? `p${entry.batchIndex}` : entry.id)),
    ).toEqual(['a', 'b', 'p3', 'p4', 'p5', 'sem'])
  })

  test('"Meus PDFs" lista os lotes em ordem crescente, sem lote por último e o mais novo primeiro no empate', () => {
    const item = (id: string, batch: number | null, createdAt: string): ProofExport => ({
      createdAt,
      expiresAt: null,
      failureCode: null,
      filter: { batch, batchSize: batch === null ? null : 100, from: null, until: null },
      id,
      proofCount: 100,
      readyAt: null,
      status: 'ready',
    })
    const sorted = sortProofExportsByBatch([
      item('l3', 3, '2026-12-08T22:37:00Z'),
      item('l2', 2, '2026-12-08T22:37:00Z'),
      item('l1', 1, '2026-12-08T22:37:00Z'),
      item('l9', 9, '2026-12-08T18:39:00Z'),
      item('todos', null, '2026-12-08T23:00:00Z'),
      item('l1-novo', 1, '2026-12-08T23:10:00Z'),
    ])
    expect(sorted.map((entry) => entry.id)).toEqual(['l1-novo', 'l1', 'l2', 'l3', 'l9', 'todos'])
  })
})

describe('ZIP de "Baixar todos"', () => {
  test('os ids saem em grupos de até 12, na ordem recebida', () => {
    const ids = Array.from({ length: 25 }, (_, index) => `id-${index}`)
    const groups = chunkProofExportIds(ids)
    expect(groups.map((group) => group.length)).toEqual([12, 12, 1])
    expect(groups.flat()).toEqual(ids)
    expect(chunkProofExportIds([])).toEqual([])
  })

  test('o nome do arquivo leva a data e, com mais de um ZIP, a parte', () => {
    const day = new Date('2026-12-08T23:10:00Z')
    expect(proofExportArchiveFileName({ day, part: 1, parts: 1 })).toBe('comprovantes-20261208.zip')
    expect(proofExportArchiveFileName({ day, part: 2, parts: 3 })).toBe(
      'comprovantes-20261208-parte-2-de-3.zip',
    )
  })

  test('o cliente posta os ids em JSON e devolve o arquivo; recusa vira erro com o código', async () => {
    const calls: { body: string; method: string; url: string }[] = []
    const responses = [
      new Response(new Blob(['zip']), { status: 200 }),
      new Response(JSON.stringify({ error: { code: 'PORTAL_PROOF_EXPORT_NOT_FOUND' } }), {
        status: 404,
      }),
    ]
    const client = createPortalClient({
      apiUrl: 'https://api.test',
      fetch: (input, init) => {
        calls.push({
          body: typeof init?.body === 'string' ? init.body : '',
          method: init?.method ?? 'GET',
          url: input instanceof Request ? input.url : input.toString(),
        })
        return Promise.resolve(responses[calls.length - 1] ?? new Response(null, { status: 500 }))
      },
      getAccessToken: () => Promise.resolve('token'),
    })

    const archive = await client.downloadProofExportsArchive(['a', 'b'])
    const failure = await client.downloadProofExportsArchive(['x']).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(PortalRequestError)

    expect(await new Response(archive).text()).toBe('zip')
    expect(calls[0]).toEqual({
      body: '{"ids":["a","b"]}',
      method: 'POST',
      url: 'https://api.test/client/me/delivery-proof-exports/archive',
    })
  })
})

describe('baixar todos os PDFs prontos', () => {
  const source = readFileSync(
    new URL('../../src/modules/shared/ProofExports.component.tsx', import.meta.url),
    'utf8',
  )

  test('o botão só aparece com mais de um PDF pronto, baixa um ZIP por grupo de até 12 e conta as falhas', () => {
    expect(source).toContain('readyItems.length > 1')
    expect(source).toContain('downloadProofExportsArchive(ids)')
    expect(source).not.toContain('readProofExportLink(item.id)')
    expect(source).toContain('PROOF_EXPORT_DOWNLOAD_GAP_MS')
    expect(source).toContain('bulk.failed')
  })

  test('falha de download tem tom de aviso, não o de sucesso, e o link por linha avisa quando falha', () => {
    expect(source).toContain("'proofs-pdf__notice proof-exports__failure'")
    expect(source).toContain('setLinkFailed(true)')
    expect(source).toContain('document.body.append(anchor)')
  })
})

describe('a fila de lotes não morre com a tela', () => {
  const read = (path: string) => readFileSync(new URL(`../../src/${path}`, import.meta.url), 'utf8')

  test('a fila vive num provedor acima de todas as páginas, e o botão só a consome', () => {
    const main = read('main.tsx')
    const button = read('modules/shared/ProofsPdfButton.component.tsx')

    expect(main).toContain('<ProofExportQueueProvider client={client}>')
    expect(main.indexOf('<ProofExportQueueProvider')).toBeLessThan(main.indexOf('<PortalApp'))
    expect(button).toContain('useProofExportQueue()')
    expect(button).not.toContain('useProofExportBatches')
  })
})

describe('barra de progresso da geração', () => {
  test('a barra soma pedidos feitos e PDFs prontos e mostra a porcentagem no texto', () => {
    const source = readFileSync(
      new URL('../../src/modules/shared/ProofsExportDialog.component.tsx', import.meta.url),
      'utf8',
    )

    expect(source).toContain('total={run.total * 2}')
    expect(source).toContain('% concluído')
  })
})

describe('andamento por etapa de cada PDF da lista', () => {
  test('fila, geração e pronto têm porcentagem; falha e expirado não têm barra', () => {
    const item = (status: ProofExport['status']): ProofExport => ({
      createdAt: '2026-12-03T10:00:00Z',
      expiresAt: null,
      failureCode: null,
      filter: { batch: null, batchSize: null, from: null, until: null },
      id: status,
      proofCount: null,
      readyAt: null,
      status,
    })

    expect(proofExportStageProgress(item('pending'))).toBe(10)
    expect(proofExportStageProgress(item('generating'))).toBe(60)
    expect(proofExportStageProgress(item('ready'))).toBe(100)
    expect(proofExportStageProgress(item('failed'))).toBeNull()
    expect(proofExportStageProgress(item('expired'))).toBeNull()
  })
})

describe('faixa do número da nota no PDF de comprovantes', () => {
  test('campo vazio é sem limite; só inteiro de 1 a 9 dígitos vale; faixa invertida é erro', () => {
    expect(parseNoteNumberRange('', '')).toEqual({ error: null, range: {} })
    expect(parseNoteNumberRange(' 48000 ', '48500')).toEqual({
      error: null,
      range: { numberFrom: 48000, numberTo: 48500 },
    })
    expect(parseNoteNumberRange('', '9').range).toEqual({ numberTo: 9 })
    for (const bad of ['0', '012', 'abc', '1.5', '-3', '1234567890']) {
      expect(parseNoteNumberRange(bad, '').error).not.toBeNull()
      expect(parseNoteNumberRange('', bad).error).not.toBeNull()
    }
    expect(parseNoteNumberRange('500', '100').error).toBe(
      'A nota inicial não pode ser maior que a final.',
    )
    expect(parseNoteNumberRange('7', '7').error).toBeNull()
  })

  test('o resumo diz a faixa em palavras, e sem faixa não há resumo', () => {
    expect(noteNumberRangeSummary({})).toBeNull()
    expect(noteNumberRangeSummary({ numberFrom: 1, numberTo: 9 })).toBe('notas de 1 a 9')
    expect(noteNumberRangeSummary({ numberFrom: 5 })).toBe('notas a partir de 5')
    expect(noteNumberRangeSummary({ numberTo: 5 })).toBe('notas até 5')
  })

  test('a prévia e o pedido levam a faixa na query, sem ela a query é a de antes', async () => {
    const urls: string[] = []
    const client = createPortalClient({
      apiUrl: 'https://api.test',
      fetch: (input) => {
        urls.push(typeof input === 'string' ? input : '')
        return Promise.resolve(new Response(JSON.stringify({ data: {} }), { status: 200 }))
      },
      getAccessToken: () => Promise.resolve('token'),
    })
    const period = { from: '2026-11-01', to: '2026-11-30' }

    await client
      .previewProofExport(period, { numberFrom: 48000, numberTo: 48500 }, 100)
      .catch(() => undefined)
    await client.previewProofExport(period, undefined, 100).catch(() => undefined)

    expect(urls[0]).toContain('numberFrom=48000&numberTo=48500')
    expect(urls[1]).not.toContain('number')
  })
})

describe('aviso de lote avulso', () => {
  test('só aparece com um lote escolhido num total maior que um', () => {
    expect(proofExportSingleBatchNotice({ batchCount: 9 }, 9)).toContain(
      'Vai gerar 1 de 9 PDFs (só o lote 9)',
    )
    expect(proofExportSingleBatchNotice({ batchCount: 9 }, 'all')).toBeNull()
    expect(proofExportSingleBatchNotice({ batchCount: 1 }, 1)).toBeNull()
  })
})

describe('filtro avançado E/OU do PDF de comprovantes', () => {
  test('a tabela de campos e operadores é a que a API valida', () => {
    const api = readFileSync(
      new URL(
        '../../../api-transportada/src/contractor-portal/domain/contractor-proof-advanced-filter.policy.ts',
        import.meta.url,
      ),
      'utf8',
    )
    for (const [field, type] of Object.entries(ADVANCED_FIELD_TYPE)) {
      expect(api).toContain(`${field}: '${type}'`)
    }
    for (const [type, operators] of Object.entries(ADVANCED_OPERATORS_BY_TYPE)) {
      const line = new RegExp(`${type}: \\[([^\\]]*)\\]`, 'u').exec(api)?.[1] ?? ''
      expect(
        line
          .replaceAll("'", '')
          .split(',')
          .map((part) => part.trim()),
      ).toEqual([...operators])
    }
  })

  test('contratante só é oferecido quando a conta tem mais de um CNPJ', () => {
    expect(advancedFieldsAvailable(false)).not.toContain('contractor')
    expect(advancedFieldsAvailable(true)).toContain('contractor')
  })

  test('o modo simples vira um grupo E só com os campos preenchidos', () => {
    expect(
      normalizeAdvancedFilter(simpleFilterToDraft(EMPTY_SIMPLE_FILTER)).request,
    ).toBeUndefined()
    const { invalidCount, request } = normalizeAdvancedFilter(
      simpleFilterToDraft({
        ...EMPTY_SIMPLE_FILTER,
        amountOperator: 'gt',
        amountValue: '1.234,5',
        recipientState: 'sp',
        recipientName: '  Franca ',
      }),
    )
    expect(invalidCount).toBe(0)
    expect(request).toEqual({
      connector: 'and',
      groups: [
        {
          connector: 'and',
          conditions: [
            { field: 'totalAmount', operator: 'gt', value: '1234.5' },
            { field: 'recipientName', operator: 'contains', value: 'Franca' },
            { field: 'recipientState', operator: 'eq', value: 'SP' },
          ],
        },
      ],
    })
  })

  test('emissão de/até e CNPJ do emitente entram no modo simples; dia que não existe é inválido', () => {
    const { invalidCount, request } = normalizeAdvancedFilter(
      simpleFilterToDraft({
        ...EMPTY_SIMPLE_FILTER,
        emitterTaxId: '12.345.678/0001-99',
        issuedFrom: '2026-11-01',
        issuedTo: '2026-11-30',
      }),
    )
    expect(invalidCount).toBe(0)
    expect(request?.groups[0]?.conditions).toEqual([
      { field: 'emitterTaxId', operator: 'eq', value: '12345678000199' },
      { field: 'issuedAt', operator: 'gte', value: '2026-11-01' },
      { field: 'issuedAt', operator: 'lte', value: '2026-11-30' },
    ])
    expect(describeAdvancedFilter(request ?? { connector: 'and', groups: [] })).toContain(
      'Data de emissão maior ou igual a 01/11/2026',
    )
    const invalid = normalizeAdvancedFilter(
      simpleFilterToDraft({
        ...EMPTY_SIMPLE_FILTER,
        issuedFrom: '2026-02-31',
        emitterTaxId: '123',
      }),
    )
    expect(invalid.invalidCount).toBe(2)
  })

  test('valor fora do formato conta como inválido; linha em branco é ignorada', () => {
    let draft = createEmptyDraft()
    const group = draft.groups[0]
    const condition = group?.conditions[0]
    if (group === undefined || condition === undefined) throw new Error('draft')
    draft = updateDraftCondition(draft, group.id, condition.id, { value: '012' })
    expect(normalizeAdvancedFilter(draft)).toEqual({ invalidCount: 1, request: undefined })
    draft = updateDraftCondition(draft, group.id, condition.id, { value: '' })
    expect(normalizeAdvancedFilter(draft)).toEqual({ invalidCount: 0, request: undefined })
  })

  test('grupos e condições: limites, troca de campo zera operador e valor, remover nunca deixa a tela vazia', () => {
    let draft = createEmptyDraft()
    for (let index = 0; index < 8; index += 1) draft = addDraftGroup(draft)
    expect(draft.groups).toHaveLength(5)
    const group = draft.groups[0]
    const condition = group?.conditions[0]
    if (group === undefined || condition === undefined) throw new Error('draft')
    draft = updateDraftCondition(draft, group.id, condition.id, { operator: 'gte', value: '9' })
    draft = updateDraftCondition(draft, group.id, condition.id, { field: 'recipientName' })
    const changed = draft.groups[0]?.conditions[0]
    expect(changed).toMatchObject({ field: 'recipientName', operator: 'contains', value: '' })
    draft = addDraftCondition(draft, group.id)
    expect(draft.groups[0]?.conditions).toHaveLength(2)
    const only = createEmptyDraft()
    const emptied = removeDraftCondition(
      only,
      only.groups[0]?.id ?? '',
      only.groups[0]?.conditions[0]?.id ?? '',
    )
    expect(emptied.groups).toHaveLength(1)
    expect(emptied.groups[0]?.conditions).toHaveLength(1)
  })

  test('a descrição lê E e OU e põe grupos entre parênteses', () => {
    expect(
      describeAdvancedFilter({
        connector: 'or',
        groups: [
          {
            connector: 'and',
            conditions: [
              { field: 'number', operator: 'gte', value: '10' },
              { field: 'recipientCity', operator: 'contains', value: 'Franca' },
            ],
          },
          { connector: 'and', conditions: [{ field: 'series', operator: 'eq', value: '2' }] },
        ],
      }),
    ).toBe(
      '(Número da nota maior ou igual a 10 E Cidade do destinatário contém Franca) OU Série é igual a 2',
    )
  })
})

describe('filtros salvos do PDF de comprovantes', () => {
  const baseFilter = (id: string, name: string): SavedProofFilter => ({
    advanced: {
      connector: 'and',
      groups: [
        {
          connector: 'or',
          conditions: [{ field: 'recipientCity', operator: 'contains', value: 'Franca' }],
        },
      ],
    },
    id,
    mode: 'advanced',
    name,
    numberFrom: '48000',
    numberTo: '',
    simple: { ...EMPTY_SIMPLE_FILTER },
  })

  test('mesmo nome (sem ligar para a caixa) troca o filtro e mantém o id; nome novo entra no fim', () => {
    const first = upsertSavedFilter([], baseFilter('a', 'Franca'))
    const replaced = upsertSavedFilter(first.list, {
      ...baseFilter('novo', 'franca'),
      numberFrom: '1',
    })
    expect(replaced.list).toHaveLength(1)
    expect(replaced.list[0]).toMatchObject({ id: 'a', name: 'franca', numberFrom: '1' })
    const added = upsertSavedFilter(replaced.list, baseFilter('b', 'Outro'))
    expect(added.list.map((item) => item.id)).toEqual(['a', 'b'])
  })

  test('passou do limite é erro e a lista não muda; excluir tira só o escolhido', () => {
    const full = Array.from({ length: SAVED_FILTERS_MAX }, (_, index) =>
      baseFilter(`id${index}`, `Filtro ${index}`),
    )
    const outcome = upsertSavedFilter(full, baseFilter('x', 'Mais um'))
    expect(outcome.error).toContain('20')
    expect(outcome.list).toBe(full)
    expect(removeSavedFilter(full, 'id3')).toHaveLength(SAVED_FILTERS_MAX - 1)
    expect(removeSavedFilter(full, 'id3').some((item) => item.id === 'id3')).toBe(false)
  })

  test('o rascunho vai e volta sem perder campo, operador, valor nem ligação', () => {
    const saved = baseFilter('a', 'x')
    const draft = savedAdvancedToDraft(saved.advanced)
    expect(draft.groups[0]?.conditions[0]?.id).toBeTruthy()
    expect(draftToSavedAdvanced(draft)).toEqual(saved.advanced)
    expect(savedAdvancedToDraft({ connector: 'and', groups: [] }).groups).toHaveLength(1)
  })

  test('o cliente lê e troca a lista na rota própria; item que não se lê sai da lista', async () => {
    const calls: { body: string | null; method: string; url: string }[] = []
    const client = createPortalClient({
      apiUrl: 'https://api.test',
      fetch: (input, init) => {
        calls.push({
          body: typeof init?.body === 'string' ? init.body : null,
          method: init?.method ?? 'GET',
          url: typeof input === 'string' ? input : '',
        })
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: { filters: [baseFilter('a', 'Franca'), { id: 'ruim', name: 'x' }] },
            }),
            { status: 200 },
          ),
        )
      },
      getAccessToken: () => Promise.resolve('token'),
    })

    const read = await client.readSavedProofFilters()
    const replaced = await client.replaceSavedProofFilters([baseFilter('a', 'Franca')])

    expect(read.map((item) => item.id)).toEqual(['a'])
    expect(replaced).toHaveLength(1)
    expect(calls[0]).toMatchObject({
      method: 'GET',
      url: 'https://api.test/client/me/proof-export-filters',
    })
    expect(calls[1]?.method).toBe('PUT')
    expect(JSON.parse(calls[1]?.body ?? '{}')).toEqual({ filters: [baseFilter('a', 'Franca')] })
  })
})
