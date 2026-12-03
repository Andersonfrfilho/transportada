/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Os casos de uso dos comprovantes no portal: o recorte vem só de `resolveScope`, a imagem é a
 * posição na lista da nota, e o PDF do período reusa o desenho do painel com linhas sem id interno.
 */
import { describe, expect, test } from 'bun:test'

import type {
  ContractorDeliveryProofPort,
  ContractorProofNote,
  ContractorProofNoteFilter,
  ContractorProofRecord,
} from '../../src/contractor-portal/application/contractor-delivery-proof.types.js'
import { createExportContractorProofPdfUseCase } from '../../src/contractor-portal/application/export-contractor-proof-pdf.use-case.js'
import {
  createReadContractorDeliveryProofImageUseCase,
  createReadContractorDeliveryProofsUseCase,
} from '../../src/contractor-portal/application/read-contractor-delivery-proofs.use-case.js'
import { CONTRACTOR_PROOF_PDF_MAX_PROOFS } from '../../src/contractor-portal/domain/contractor-delivery-proof.constant.js'
import {
  ContractorDeliveryNotFoundError,
  ContractorDeliveryProofsEmptyError,
  ContractorProofPdfBusyError,
} from '../../src/contractor-portal/domain/contractor-portal.error.js'
import type { ContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import type { TripProofPdfRenderer } from '../../src/trips/application/trip-proof-report.port.js'
import type { TripProofPdfBlock } from '../../src/trips/domain/trip-proof-report.types.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000002'
const DOCUMENT_ID = '00000000-0000-4000-8000-000000000701'
const ACCESS_KEY = `3526${'1'.repeat(40)}`
const SCOPE = { contractorIds: ['c-1'], taxIds: ['12345678000199'] } as unknown as ContractorScope
const CONTEXT: CompanyContext = {
  companyId: COMPANY_ID,
  kind: 'company',
  membershipId: '00000000-0000-4000-8000-000000000003',
  permissions: new Set(['deliveries.track'] as const),
  roles: ['contractor'],
  userId: '00000000-0000-4000-8000-000000000001',
}
const PERIOD = {
  from: new Date('2026-11-01T03:00:00.000Z'),
  until: new Date('2026-12-01T03:00:00.000Z'),
}

function record(input: Partial<ContractorProofRecord> = {}): ContractorProofRecord {
  return {
    createdAt: new Date('2026-11-10T15:00:00.000Z'),
    kind: 'photo',
    nfeDocumentId: DOCUMENT_ID,
    original: { bucket: 'b', mimeType: 'image/jpeg', objectKey: 'tenants/x/original' },
    thumbnail: { bucket: 'b', mimeType: 'image/jpeg', objectKey: 'tenants/x/thumb' },
    ...input,
  }
}

function note(index: number): ContractorProofNote {
  return {
    accessKey: `3526${String(index).padStart(40, '0')}`,
    deliveredAt: new Date('2026-11-10T14:00:00.000Z'),
    nfeDocumentId: `doc-${index}`,
    number: String(1000 + index),
    recipientName: 'Loja Exemplo',
    returnedAt: null,
    series: '1',
  }
}

function createProofs(input: {
  readonly documentId?: string | null
  readonly notes?: readonly ContractorProofNote[]
  readonly records?: readonly ContractorProofRecord[]
}) {
  const scopes: ContractorScope[] = []
  const filters: ContractorProofNoteFilter[] = []
  const port: ContractorDeliveryProofPort = {
    findDocumentId: async (params) => {
      scopes.push(params.scope)
      return input.documentId === undefined ? DOCUMENT_ID : input.documentId
    },
    listDocumentProofs: async () => input.records ?? [],
    listPeriodNotes: async (params) => {
      scopes.push(params.scope)
      filters.push(params.filter)
      return (input.notes ?? []).slice(0, params.limit)
    },
  }
  return { filters, port, scopes }
}

const repository = { resolveScope: async () => SCOPE }

describe('casos de uso dos comprovantes do portal', () => {
  test('a lista numera pela ordem de chegada e só diz se há miniatura', async () => {
    const { port, scopes } = createProofs({
      records: [record(), record({ kind: 'signature', thumbnail: null })],
    })
    const list = createReadContractorDeliveryProofsUseCase({ proofs: port, repository })

    const result = await list({ accessKey: ACCESS_KEY, context: CONTEXT })

    expect(result).toEqual([
      { createdAt: '2026-11-10T15:00:00.000Z', hasThumbnail: true, kind: 'photo', position: 1 },
      {
        createdAt: '2026-11-10T15:00:00.000Z',
        hasThumbnail: false,
        kind: 'signature',
        position: 2,
      },
    ])
    expect(scopes).toEqual([SCOPE])
  })

  test('nota fora do recorte é 404, igual a nota que não existe', async () => {
    const { port } = createProofs({ documentId: null })
    const list = createReadContractorDeliveryProofsUseCase({ proofs: port, repository })

    await expect(list({ accessKey: ACCESS_KEY, context: CONTEXT })).rejects.toBeInstanceOf(
      ContractorDeliveryNotFoundError,
    )
  })

  test('a imagem é a posição pedida; miniatura ausente cai no original; não imagem é 404', async () => {
    const reads: string[] = []
    const storage = {
      getObjectStream: async (params: { readonly bucket: string; readonly key: string }) => {
        reads.push(params.key)
        return new Response('x').body as ReadableStream<Uint8Array>
      },
    }
    const { port } = createProofs({
      records: [
        record(),
        record({ thumbnail: null }),
        record({ original: { bucket: 'b', mimeType: 'application/pdf', objectKey: 'k' } }),
      ],
    })
    const read = createReadContractorDeliveryProofImageUseCase({
      proofs: port,
      repository,
      storage,
    })

    await read({ accessKey: ACCESS_KEY, context: CONTEXT, position: 1, size: 'thumbnail' })
    await read({ accessKey: ACCESS_KEY, context: CONTEXT, position: 2, size: 'thumbnail' })
    await read({ accessKey: ACCESS_KEY, context: CONTEXT, position: 1, size: 'full' })

    expect(reads).toEqual(['tenants/x/thumb', 'tenants/x/original', 'tenants/x/original'])
    for (const position of [3, 4]) {
      await expect(
        read({ accessKey: ACCESS_KEY, context: CONTEXT, position, size: 'full' }),
      ).rejects.toBeInstanceOf(ContractorDeliveryNotFoundError)
    }
  })

  function createExport(input: {
    readonly notes: readonly ContractorProofNote[]
    readonly records: readonly ContractorProofRecord[]
  }) {
    const rendered: { blocks: readonly TripProofPdfBlock[]; closingNote: string | undefined }[] = []
    const renderer: TripProofPdfRenderer = {
      render: async (params) => {
        rendered.push({ blocks: params.blocks, closingNote: params.closingNote })
        return new Response('%PDF').body as ReadableStream<Uint8Array>
      },
    }
    const { filters, port } = createProofs({ notes: input.notes, records: input.records })
    const exportPdf = createExportContractorProofPdfUseCase({
      clock: () => new Date('2026-12-03T12:00:00.000Z'),
      proofs: port,
      renderer,
      report: {
        findExporterName: async () => 'Cliente Exemplo',
        findLetterhead: async () => ({ legalName: 'Transp', logoBytes: undefined, taxLine: '' }),
      },
      repository,
      storage: {
        getObjectStream: async () => new Response('x').body as ReadableStream<Uint8Array>,
      },
    })
    return { exportPdf, filters, rendered }
  }

  test('o PDF repassa o filtro da lista (situação e busca) com o relógio do pedido', async () => {
    const first = note(1)
    const { exportPdf, filters } = createExport({
      notes: [first],
      records: [record({ nfeDocumentId: first.nfeDocumentId })],
    })

    await exportPdf({
      context: CONTEXT,
      filter: { search: '1001', status: 'delivered' },
      period: PERIOD,
    })

    expect(filters).toEqual([
      { now: new Date('2026-12-03T12:00:00.000Z'), search: '1001', status: 'delivered' },
    ])
  })

  test('um PDF por pessoa de cada vez: o segundo clique recebe 429 e o primeiro termina', async () => {
    const first = note(1)
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { port } = createProofs({
      notes: [first],
      records: [record({ nfeDocumentId: first.nfeDocumentId })],
    })
    const exportPdf = createExportContractorProofPdfUseCase({
      clock: () => new Date('2026-12-03T12:00:00.000Z'),
      proofs: port,
      renderer: {
        render: async () => {
          await gate
          return new Response('%PDF').body as ReadableStream<Uint8Array>
        },
      },
      report: {
        findExporterName: async () => undefined,
        findLetterhead: async () => ({ legalName: 'Transp', logoBytes: undefined, taxLine: '' }),
      },
      repository,
      storage: {
        getObjectStream: async () => new Response('x').body as ReadableStream<Uint8Array>,
      },
    })

    const running = exportPdf({ context: CONTEXT, period: PERIOD })
    await expect(exportPdf({ context: CONTEXT, period: PERIOD })).rejects.toBeInstanceOf(
      ContractorProofPdfBusyError,
    )
    release()
    await running
    await expect(exportPdf({ context: CONTEXT, period: PERIOD })).resolves.toBeDefined()
  })

  test('o PDF traz um bloco por comprovante, com a nota e sem id interno', async () => {
    const first = note(1)
    const { exportPdf, rendered } = createExport({
      notes: [first],
      records: [
        record({ nfeDocumentId: first.nfeDocumentId }),
        record({ kind: 'signature', nfeDocumentId: first.nfeDocumentId }),
      ],
    })

    const result = await exportPdf({ context: CONTEXT, period: PERIOD })

    expect(result.filename).toBe('comprovantes-20261203.pdf')
    const [call] = rendered
    expect(call?.closingNote).toBeUndefined()
    const lines = (call?.blocks ?? []).map((block) => ('infoLines' in block ? block.infoLines : []))
    expect(lines[0]?.[0]).toBe('NF-e 1001 · Série 1 · Canhoto 1 de 2')
    expect(lines[1]?.[0]).toBe('NF-e 1001 · Série 1 · Assinatura 2 de 2')
    const text = JSON.stringify(lines)
    expect(text).not.toContain(first.nfeDocumentId)
    expect(text).not.toContain('Viagem')
  })

  test('período sem comprovante não gera PDF vazio', async () => {
    const { exportPdf, rendered } = createExport({ notes: [], records: [] })

    await expect(exportPdf({ context: CONTEXT, period: PERIOD })).rejects.toBeInstanceOf(
      ContractorDeliveryProofsEmptyError,
    )
    expect(rendered).toEqual([])
  })

  test('acima do teto o PDF para no teto e avisa na última página', async () => {
    const notes = Array.from({ length: CONTRACTOR_PROOF_PDF_MAX_PROOFS + 5 }, (_, index) =>
      note(index),
    )
    const { exportPdf, rendered } = createExport({
      notes,
      records: notes.map((entry) => record({ nfeDocumentId: entry.nfeDocumentId })),
    })

    await exportPdf({ context: CONTEXT, period: PERIOD })

    expect(rendered[0]?.blocks).toHaveLength(CONTRACTOR_PROOF_PDF_MAX_PROOFS)
    expect(rendered[0]?.closingNote).toContain(`${CONTRACTOR_PROOF_PDF_MAX_PROOFS} primeiros`)
  })
})
