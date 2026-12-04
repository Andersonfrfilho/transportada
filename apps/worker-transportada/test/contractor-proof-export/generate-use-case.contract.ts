/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (`code-standart.md` §18): o ciclo de vida do pedido — pronto, nova tentativa com espera
 * persistida, falha com código legível, reentrega sem efeito — e a limpeza do arquivo temporário.
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import type {
  ClaimedProofExport,
  ContractorProofExportRepositoryPort,
} from '../../src/contractor-proof-export/application/contractor-proof-export.port.js'
import {
  createGenerateContractorProofExportUseCase,
  resolveRetryDelayMs,
} from '../../src/contractor-proof-export/application/generate-contractor-proof-export.use-case.js'
import { PROOF_PDF_TEXT } from '../../src/contractor-proof-export/domain/contractor-proof-export-text.constant.js'
import type { PeriodProof } from '../../src/contractor-proof-export/domain/contractor-proof-export.types.js'
import type { RenderContractorProofPdfParams } from '../../src/contractor-proof-export/infrastructure/contractor-proof-pdf.renderer.js'
import { CONTRACTOR_PROOF_EXPORT_FAILURE } from '../../src/shared/contractor-proof-export.constant.js'

const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const EXPORT_ID = '00000000-0000-4000-8000-0000000000c2'
const NOW = new Date('2026-12-03T12:00:00.000Z')
const PDF_BYTES = new TextEncoder().encode('%PDF-1.7 contract')

function claimOf(overrides: Partial<ClaimedProofExport> = {}): ClaimedProofExport {
  return {
    attempt: 1,
    companyId: COMPANY_ID,
    filter: {
      from: new Date('2026-11-01T03:00:00.000Z'),
      search: undefined,
      status: undefined,
      until: NOW,
    },
    id: EXPORT_ID,
    maxAttempts: 5,
    requestedByUserId: '00000000-0000-4000-8000-0000000000c3',
    scopeKind: 'bound',
    scopeTaxIds: ['12345678000199'],
    ...overrides,
  }
}

function proofOf(position: number): PeriodProof {
  return {
    createdAt: NOW,
    kind: 'photo',
    nfeDocumentId: `document-${position}`,
    note: {
      deliveredAt: null,
      nfeDocumentId: `document-${position}`,
      number: String(position),
      recipientName: null,
      returnedAt: null,
      series: '1',
    },
    original: { bucket: 'private', mimeType: 'image/jpeg', objectKey: `proof/${position}.jpg` },
  }
}

type Calls = {
  deleted: string[]
  failed: Array<{ failureCode: string }>
  ready: Array<{ objectKey: string; sizeBytes: number }>
  rendered: RenderContractorProofPdfParams[]
  retried: Array<{ nextAttemptAt: Date }>
  stored: Array<{ contentLength: number; key: string; sha256: string; bytes: Uint8Array }>
}

function harness(input: {
  claim?: ClaimedProofExport | undefined
  proofs?: readonly PeriodProof[]
  deleteError?: unknown
  markReadyError?: unknown
  storeError?: unknown
  temporaryDirectory: string
  maxProofs?: number
}) {
  const calls: Calls = { deleted: [], failed: [], ready: [], rendered: [], retried: [], stored: [] }
  const repository: ContractorProofExportRepositoryPort = {
    claim: async () => input.claim,
    findExporterName: async () => 'Maria Operadora',
    findLetterhead: async () => ({
      legalName: 'Transportes SA',
      logoBytes: undefined,
      taxLine: 'CNPJ 1',
    }),
    listProofs: async () => input.proofs ?? [],
    markFailed: async (params) => void calls.failed.push({ failureCode: params.failureCode }),
    markReady: async (params) => {
      if (input.markReadyError !== undefined) throw input.markReadyError
      calls.ready.push({ objectKey: params.objectKey, sizeBytes: params.sizeBytes })
    },
    scheduleRetry: async (params) =>
      void calls.retried.push({ nextAttemptAt: params.nextAttemptAt }),
  }
  const generate = createGenerateContractorProofExportUseCase({
    bucket: 'private',
    claimOwner: 'worker-1',
    ...(input.maxProofs === undefined ? {} : { maxProofs: input.maxProofs }),
    now: () => NOW,
    renderer: {
      render: async (params) => {
        calls.rendered.push(params)
        await writeFile(params.outputPath, PDF_BYTES)
      },
    },
    repository,
    storage: {
      deleteObject: async ({ key }) => {
        calls.deleted.push(key)
        if (input.deleteError !== undefined) throw input.deleteError
      },
      getObjectStream: async () =>
        new Response(new Uint8Array([1])).body as ReadableStream<Uint8Array>,
      storeObject: async (stored) => {
        if (input.storeError !== undefined) throw input.storeError
        const bytes = new Uint8Array(await new Response(stored.body).arrayBuffer())
        calls.stored.push({
          bytes,
          contentLength: stored.contentLength,
          key: stored.key,
          sha256: stored.sha256,
        })
        return {}
      },
    },
    temporaryDirectory: input.temporaryDirectory,
  })
  return { calls, generate }
}

describe('geração do PDF de comprovantes do portal (spec 354 D1)', () => {
  let directory = ''
  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'proof-export-contract-'))
  })
  afterAll(async () => {
    await rm(directory, { force: true, recursive: true })
  })

  const params = { companyId: COMPANY_ID, correlationId: 'correlation-1', exportId: EXPORT_ID }

  test('pedido que o claim não entrega (repetido, de outro worker ou pronto) não faz nada', async () => {
    const { calls, generate } = harness({ claim: undefined, temporaryDirectory: directory })
    expect(await generate(params)).toBe('skipped')
    expect(calls.rendered).toHaveLength(0)
    expect(calls.ready).toHaveLength(0)
  })

  test('gera, envia com tamanho e sha-256 do arquivo, grava a chave por tentativa e limpa o temporário', async () => {
    const { calls, generate } = harness({
      claim: claimOf({ attempt: 2 }),
      proofs: [proofOf(1), proofOf(2)],
      temporaryDirectory: directory,
    })
    expect(await generate(params)).toBe('generated')

    const expectedKey = `contractor-proof-exports/${COMPANY_ID}/${EXPORT_ID}/2.pdf`
    expect(calls.stored).toHaveLength(1)
    expect(calls.stored[0]?.key).toBe(expectedKey)
    expect(calls.stored[0]?.contentLength).toBe(PDF_BYTES.length)
    expect(calls.stored[0]?.sha256).toBe(createHash('sha256').update(PDF_BYTES).digest('hex'))
    expect(calls.stored[0]?.bytes).toEqual(PDF_BYTES)
    expect(calls.ready).toEqual([{ objectKey: expectedKey, sizeBytes: PDF_BYTES.length }])
    expect(existsSync(calls.rendered[0]?.outputPath ?? 'missing')).toBeFalse()
    expect(calls.rendered[0]?.exportedBy).toBe('Maria Operadora')
    expect(calls.rendered[0]?.blocks).toHaveLength(2)
    expect(calls.rendered[0]?.closingNote).toBeUndefined()
  })

  test('passou do teto: desenha o teto e avisa na última página', async () => {
    const { calls, generate } = harness({
      claim: claimOf(),
      maxProofs: 2,
      proofs: [proofOf(1), proofOf(2), proofOf(3)],
      temporaryDirectory: directory,
    })
    expect(await generate(params)).toBe('generated')
    expect(calls.rendered[0]?.blocks).toHaveLength(2)
    expect(calls.rendered[0]?.closingNote).toBe(PROOF_PDF_TEXT.truncated)
  })

  test('sem comprovante no recorte é falha definitiva, sem nova tentativa', async () => {
    const { calls, generate } = harness({
      claim: claimOf(),
      proofs: [],
      temporaryDirectory: directory,
    })
    expect(await generate(params)).toBe('failed')
    expect(calls.failed).toEqual([{ failureCode: CONTRACTOR_PROOF_EXPORT_FAILURE.noProofs }])
    expect(calls.retried).toHaveLength(0)
  })

  test('erro temporário volta a pending com espera exponencial persistida', async () => {
    for (const attempt of [1, 2, 3]) {
      const { calls, generate } = harness({
        claim: claimOf({ attempt }),
        proofs: [proofOf(1)],
        storeError: new Error('bucket indisponível'),
        temporaryDirectory: directory,
      })
      expect(await generate(params)).toBe('retry_scheduled')
      expect(calls.failed).toHaveLength(0)
      expect(calls.retried[0]?.nextAttemptAt.getTime()).toBe(
        NOW.getTime() + 30_000 * 2 ** (attempt - 1),
      )
      expect(existsSync(calls.rendered[0]?.outputPath ?? 'missing')).toBeFalse()
    }
    expect([1, 2, 3].map(resolveRetryDelayMs)).toEqual([30_000, 60_000, 120_000])
  })

  test('esgotadas as tentativas, termina failed com o código da falha', async () => {
    const { calls, generate } = harness({
      claim: claimOf({ attempt: 5, maxAttempts: 5 }),
      proofs: [proofOf(1)],
      storeError: new Error('bucket indisponível'),
      temporaryDirectory: directory,
    })
    expect(await generate(params)).toBe('failed')
    expect(calls.failed).toEqual([{ failureCode: CONTRACTOR_PROOF_EXPORT_FAILURE.exhausted }])
    expect(calls.retried).toHaveLength(0)
  })

  test('arquivo acima do limite do bucket é falha definitiva legível, não cinco tentativas', async () => {
    const tooLarge = Object.assign(new Error('Object exceeds the configured size limit'), {
      code: 'OBJECT_STORAGE_OBJECT_TOO_LARGE',
    })
    const { calls, generate } = harness({
      claim: claimOf(),
      proofs: [proofOf(1)],
      storeError: tooLarge,
      temporaryDirectory: directory,
    })
    expect(await generate(params)).toBe('failed')
    expect(calls.failed).toEqual([{ failureCode: CONTRACTOR_PROOF_EXPORT_FAILURE.tooLarge }])
    expect(calls.retried).toHaveLength(0)
  })
  test('o arquivo subiu mas o pedido não ficou pronto: apaga o objeto da tentativa e agenda nova tentativa (T5.2 B4)', async () => {
    const { calls, generate } = harness({
      claim: claimOf({ attempt: 2 }),
      markReadyError: new Error('database is down'),
      proofs: [proofOf(1)],
      temporaryDirectory: directory,
    })
    expect(await generate(params)).toBe('retry_scheduled')
    expect(calls.deleted).toEqual([`contractor-proof-exports/${COMPANY_ID}/${EXPORT_ID}/2.pdf`])
    expect(calls.ready).toHaveLength(0)
  })

  test('esgotadas as tentativas, o objeto da última também sai; erro ao apagar não muda o desfecho', async () => {
    const { calls, generate } = harness({
      claim: claimOf({ attempt: 5, maxAttempts: 5 }),
      deleteError: new Error('storage is down'),
      markReadyError: new Error('database is down'),
      proofs: [proofOf(1)],
      temporaryDirectory: directory,
    })
    expect(await generate(params)).toBe('failed')
    expect(calls.deleted).toHaveLength(1)
    expect(calls.failed).toEqual([{ failureCode: CONTRACTOR_PROOF_EXPORT_FAILURE.exhausted }])
  })

  test('falha antes do envio não apaga nada', async () => {
    const { calls, generate } = harness({
      claim: claimOf(),
      proofs: [],
      temporaryDirectory: directory,
    })
    expect(await generate(params)).toBe('failed')
    expect(calls.deleted).toEqual([])
  })
})
