/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 (ADR-0119): o pedido de PDF de comprovantes. O recorte vem só de `resolveScope`, o pedido é idempotente,
 * o teto é 500 e o link só existe para o próprio pedido pronto, dentro da validade e com o recorte de hoje.
 */
import { describe, expect, test } from 'bun:test'

import type {
  ContractorDeliveryProofPort,
  ContractorProofRecord,
} from '../../src/contractor-portal/application/contractor-delivery-proof.types.js'
import type {
  ContractorProofExportRecord,
  ContractorProofExportRepositoryPort,
  RequestContractorProofExportRecordParams,
} from '../../src/contractor-portal/application/contractor-proof-export.types.js'
import { unzipSync } from 'fflate'

import { createReadContractorProofExportArchiveUseCase } from '../../src/contractor-portal/application/read-contractor-proof-export-archive.use-case.js'
import { createListContractorProofExportsUseCase } from '../../src/contractor-portal/application/list-contractor-proof-exports.use-case.js'
import { createPreviewContractorProofExportUseCase } from '../../src/contractor-portal/application/preview-contractor-proof-export.use-case.js'
import { createReadContractorProofExportLinkUseCase } from '../../src/contractor-portal/application/read-contractor-proof-export-link.use-case.js'
import { createRequestContractorProofExportUseCase } from '../../src/contractor-portal/application/request-contractor-proof-export.use-case.js'
import { createRetryContractorProofExportUseCase } from '../../src/contractor-portal/application/retry-contractor-proof-export.use-case.js'
import {
  ContractorDeliveryProofsEmptyError,
  ContractorProofExportTooLargeError,
  PortalProofExportNotFoundError,
} from '../../src/contractor-portal/domain/contractor-portal.error.js'
import {
  buildContractorProofExportIdempotencyKey,
  buildContractorProofExportScopeSignature,
} from '../../src/contractor-portal/domain/contractor-proof-export-key.policy.js'
import type { ContractorScope } from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import {
  CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS,
  CONTRACTOR_PROOF_EXPORT_MAX_PROOFS,
} from '../../src/shared/contractor-proof-export.constant.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000002'
const USER_ID = '00000000-0000-4000-8000-000000000001'
const EXPORT_ID = '00000000-0000-4000-8000-000000000a01'
const SCOPE = { contractorIds: ['c-1'], taxIds: ['12345678000199'] } as unknown as ContractorScope
const OTHER_SCOPE = {
  contractorIds: ['c-2'],
  taxIds: ['99999999000100'],
} as unknown as ContractorScope
const NOW = new Date('2026-12-03T12:00:00.000Z')
const PERIOD = {
  from: new Date('2026-11-01T03:00:00.000Z'),
  until: new Date('2026-12-01T03:00:00.000Z'),
}
const CONTEXT: CompanyContext = {
  companyId: COMPANY_ID,
  kind: 'company',
  membershipId: '00000000-0000-4000-8000-000000000003',
  permissions: new Set(['deliveries.track'] as const),
  roles: ['contractor'],
  userId: USER_ID,
}

function proofRecord(nfeDocumentId: string): ContractorProofRecord {
  return {
    createdAt: NOW,
    kind: 'photo',
    nfeDocumentId,
    original: { bucket: 'b', mimeType: 'image/jpeg', objectKey: 'k' },
    thumbnail: null,
  }
}

function createProofs(proofCount: number) {
  const scopes: ContractorScope[] = []
  const port: ContractorDeliveryProofPort = {
    findDocumentId: async () => null,
    listDocumentProofs: async () =>
      Array.from({ length: proofCount }, (_, index) => proofRecord(`doc-${index}`)),
    listPeriodNotes: async (input) => {
      scopes.push(input.scope)
      return []
    },
  }
  return { port, scopes }
}

function exportRecord(
  overrides: Partial<ContractorProofExportRecord> = {},
): ContractorProofExportRecord {
  return {
    createdAt: NOW,
    expiresAt: new Date(NOW.getTime() + 86_400_000),
    failureCode: null,
    filter: { from: PERIOD.from.toISOString(), until: PERIOD.until.toISOString() },
    id: EXPORT_ID,
    objectKey: 'contractor-proof-exports/x.pdf',
    proofCount: 3,
    readyAt: NOW,
    requestedByUserId: USER_ID,
    scopeKind: 'bound',
    scopeSignature: buildContractorProofExportScopeSignature(SCOPE.taxIds),
    scopeTaxIds: SCOPE.taxIds,
    status: 'ready',
    ...overrides,
  }
}

function createRepository(overrides: Partial<ContractorProofExportRepositoryPort> = {}) {
  const requests: RequestContractorProofExportRecordParams[] = []
  const audits: { exportId: string; newExportId: string }[] = []
  const repository: ContractorProofExportRepositoryPort = {
    auditRetry: async (params) => {
      audits.push({ exportId: params.exportId, newExportId: params.newExportId })
    },
    findForUser: async () => null,
    listForCompany: async () => ({ rows: [], total: 0 }),
    listForUser: async () => [],
    request: async (params) => {
      requests.push(params)
      return { created: true, record: exportRecord({ id: params.newId, status: 'pending' }) }
    },
    retryMany: async () => [],
    ...overrides,
  }
  return { audits, repository, requests }
}

function createRequestUseCase(input: {
  readonly proofCount: number
  readonly repository: ContractorProofExportRepositoryPort
  readonly scope?: ContractorScope
}) {
  const proofs = createProofs(input.proofCount)
  const resolved: CompanyContext[] = []
  const useCase = createRequestContractorProofExportUseCase({
    clock: () => NOW,
    newId: () => EXPORT_ID,
    portal: {
      resolveScope: async ({ context }) => {
        resolved.push(context)
        return input.scope ?? SCOPE
      },
    },
    proofs: proofs.port,
    repository: input.repository,
  })
  return { proofs, resolved, useCase }
}

function createBatchProofs(noteCount: number) {
  const port: ContractorDeliveryProofPort = {
    findDocumentId: async () => null,
    listDocumentProofs: async ({ nfeDocumentIds }) => nfeDocumentIds.map(proofRecord),
    listPeriodNotes: async ({ limit }) =>
      Array.from({ length: Math.min(noteCount, limit) }, (_, index) => ({
        accessKey: `key-${index}`,
        deliveredAt: null,
        nfeDocumentId: `doc-${index}`,
        number: String(index),
        recipientName: null,
        returnedAt: null,
        series: '1',
      })),
  }
  return port
}

describe('lotes do pedido de PDF de comprovantes (filtro grande)', () => {
  test('a prévia conta os comprovantes do filtro e divide em lotes do tamanho pedido', async () => {
    const preview = createPreviewContractorProofExportUseCase({
      clock: () => NOW,
      portal: { resolveScope: async () => SCOPE },
      proofs: createBatchProofs(1607),
    })

    const result = await preview({
      batchSize: 100,
      context: CONTEXT,
      filter: { status: 'delivered' },
      period: PERIOD,
    })

    expect(result).toMatchObject({
      batchCount: 17,
      batchSize: 100,
      maxBatchSize: 100,
      noteCount: 1607,
      proofCount: 1607,
      truncated: false,
    })
    expect(result.sample).toHaveLength(10)
    expect(Object.keys(result.sample[0] ?? {}).sort()).toEqual([
      'number',
      'proofCount',
      'recipientName',
      'series',
    ])
  })

  test('sem tamanho a prévia usa o teto do PDF e avisa quando o filtro passou do que ordena de uma vez', async () => {
    const preview = createPreviewContractorProofExportUseCase({
      clock: () => NOW,
      portal: { resolveScope: async () => SCOPE },
      proofs: createBatchProofs(6000),
    })

    const result = await preview({ context: CONTEXT, filter: {}, period: PERIOD })

    expect(result.batchSize).toBe(100)
    expect(result.truncated).toBe(true)
  })

  test('o pedido de um lote grava o lote no filtro e conta só a fatia dele; o filtro inteiro acima do teto continua recusado', async () => {
    const { repository, requests } = createRepository()
    const useCase = createRequestContractorProofExportUseCase({
      clock: () => NOW,
      newId: () => EXPORT_ID,
      portal: { resolveScope: async () => SCOPE },
      proofs: createBatchProofs(230),
      repository,
    })
    const base = { context: CONTEXT, correlationId: 'c', filter: {}, period: PERIOD }

    await useCase({ ...base, batch: { index: 3, size: 100 } })
    await expect(useCase(base)).rejects.toBeInstanceOf(ContractorProofExportTooLargeError)
    await expect(useCase({ ...base, batch: { index: 4, size: 100 } })).rejects.toBeInstanceOf(
      ContractorDeliveryProofsEmptyError,
    )

    expect(requests).toHaveLength(1)
    expect(requests[0]?.proofCount).toBe(30)
    expect(requests[0]?.filter).toMatchObject({ batch: 3, batchSize: 100 })
  })

  test('a faixa de número vai gravada no pedido, muda a chave e o reprocesso a mantém', async () => {
    const { repository, requests } = createRepository()
    const useCase = createRequestContractorProofExportUseCase({
      clock: () => NOW,
      newId: () => EXPORT_ID,
      portal: { resolveScope: async () => SCOPE },
      proofs: createBatchProofs(30),
      repository,
    })

    await useCase({
      context: CONTEXT,
      correlationId: 'c',
      filter: { numberFrom: 48000, numberTo: 48500 },
      period: PERIOD,
    })

    expect(requests[0]?.filter).toMatchObject({ numberFrom: 48000, numberTo: 48500 })
    const base = { from: PERIOD.from.toISOString(), until: PERIOD.until.toISOString() }
    const key = (extra: { numberFrom?: number; numberTo?: number }) =>
      buildContractorProofExportIdempotencyKey({
        companyId: COMPANY_ID,
        filter: { ...base, ...extra },
        scopeSignature: 's',
        userId: USER_ID,
      })
    expect(key({ numberFrom: 1 })).not.toBe(key({}))
    expect(key({ numberFrom: 1 })).not.toBe(key({ numberTo: 1 }))
    expect(key({ numberFrom: 1, numberTo: 2 })).not.toBe(key({ numberFrom: 1, numberTo: 3 }))
  })

  test('lotes diferentes do mesmo filtro têm chaves diferentes; sem lote a chave não muda', () => {
    const filter = { from: PERIOD.from.toISOString(), until: PERIOD.until.toISOString() }
    const key = (extra: { batch?: number; batchSize?: number }) =>
      buildContractorProofExportIdempotencyKey({
        companyId: COMPANY_ID,
        filter: { ...filter, ...extra },
        scopeSignature: 's',
        userId: USER_ID,
      })

    expect(key({ batch: 1, batchSize: 100 })).not.toBe(key({ batch: 2, batchSize: 100 }))
    expect(key({ batch: 1, batchSize: 100 })).not.toBe(key({ batch: 1, batchSize: 50 }))
    expect(key({ batch: 1, batchSize: 100 })).not.toBe(key({}))
  })
})

describe('pedido de PDF de comprovantes do portal (spec 354 D1)', () => {
  test('grava o pedido com o recorte resolvido pelo servidor e responde como criado', async () => {
    const { repository, requests } = createRepository()
    const { resolved, useCase } = createRequestUseCase({ proofCount: 3, repository })

    const result = await useCase({
      context: CONTEXT,
      correlationId: 'corr-1',
      filter: { search: undefined, status: 'delivered' },
      period: PERIOD,
    })

    expect(result.created).toBe(true)
    expect(result.view.status).toBe('pending')
    expect(requests).toHaveLength(1)
    expect(requests[0]?.scopeTaxIds).toEqual(SCOPE.taxIds)
    expect(requests[0]?.companyId).toBe(COMPANY_ID)
    expect(requests[0]?.userId).toBe(USER_ID)
    expect(requests[0]?.filter.status).toBe('delivered')
    expect(resolved.length).toBeGreaterThan(0)
  })

  test('o pedido repetido devolve o existente sem criar outro', async () => {
    const { repository } = createRepository({
      request: async () => ({ created: false, record: exportRecord({ status: 'generating' }) }),
    })
    const { useCase } = createRequestUseCase({ proofCount: 3, repository })

    const result = await useCase({
      context: CONTEXT,
      correlationId: 'corr-1',
      filter: {},
      period: PERIOD,
    })

    expect(result.created).toBe(false)
    expect(result.view.status).toBe('generating')
  })

  test('a visão do portal é fechada: sem objeto, recorte nem documento', async () => {
    const { repository } = createRepository({
      request: async () => ({ created: false, record: exportRecord() }),
    })
    const { useCase } = createRequestUseCase({ proofCount: 3, repository })

    const { view } = await useCase({
      context: CONTEXT,
      correlationId: 'corr-1',
      filter: {},
      period: PERIOD,
    })

    expect(Object.keys(view).sort()).toEqual([
      'createdAt',
      'expiresAt',
      'failureCode',
      'filter',
      'id',
      'proofCount',
      'readyAt',
      'status',
    ])
    expect(Object.keys(view.filter).sort()).toEqual(['batch', 'batchSize', 'from', 'until'])
  })

  test(`passou de ${CONTRACTOR_PROOF_EXPORT_MAX_PROOFS} comprovantes é CONTRACTOR_PROOF_EXPORT_TOO_LARGE e nada é gravado`, async () => {
    const { repository, requests } = createRepository()
    const { useCase } = createRequestUseCase({
      proofCount: CONTRACTOR_PROOF_EXPORT_MAX_PROOFS + 1,
      repository,
    })

    await expect(
      useCase({ context: CONTEXT, correlationId: 'c', filter: {}, period: PERIOD }),
    ).rejects.toBeInstanceOf(ContractorProofExportTooLargeError)
    expect(requests).toEqual([])
  })

  test(`exatamente ${CONTRACTOR_PROOF_EXPORT_MAX_PROOFS} comprovantes ainda é aceito`, async () => {
    const { repository, requests } = createRepository()
    const { useCase } = createRequestUseCase({
      proofCount: CONTRACTOR_PROOF_EXPORT_MAX_PROOFS,
      repository,
    })

    await useCase({ context: CONTEXT, correlationId: 'c', filter: {}, period: PERIOD })

    expect(requests).toHaveLength(1)
  })

  test('período sem comprovante é CONTRACTOR_DELIVERY_PROOFS_EMPTY e nada é gravado', async () => {
    const { repository, requests } = createRepository()
    const { useCase } = createRequestUseCase({ proofCount: 0, repository })

    await expect(
      useCase({ context: CONTEXT, correlationId: 'c', filter: {}, period: PERIOD }),
    ).rejects.toBeInstanceOf(ContractorDeliveryProofsEmptyError)
    expect(requests).toEqual([])
  })

  test('a chave de idempotência muda com usuário, recorte e filtro, e não com a hora do dia', () => {
    const signature = buildContractorProofExportScopeSignature(SCOPE.taxIds)
    const filter = { from: '2026-11-01T03:00:00.000Z', until: '2026-12-01T03:00:00.000Z' }
    const base = { companyId: COMPANY_ID, filter, scopeSignature: signature, userId: USER_ID }
    const key = buildContractorProofExportIdempotencyKey(base)

    expect(buildContractorProofExportIdempotencyKey({ ...base })).toBe(key)
    expect(
      buildContractorProofExportIdempotencyKey({
        ...base,
        filter: { ...filter, until: '2026-12-01T21:59:59.000Z' },
      }),
    ).toBe(key)
    expect(
      buildContractorProofExportIdempotencyKey({ ...base, userId: crypto.randomUUID() }),
    ).not.toBe(key)
    expect(
      buildContractorProofExportIdempotencyKey({
        ...base,
        scopeSignature: buildContractorProofExportScopeSignature(OTHER_SCOPE.taxIds),
      }),
    ).not.toBe(key)
    expect(
      buildContractorProofExportIdempotencyKey({ ...base, filter: { ...filter, status: 'late' } }),
    ).not.toBe(key)
    expect(
      buildContractorProofExportScopeSignature(['b', 'a']) ===
        buildContractorProofExportScopeSignature(['a', 'b']),
    ).toBe(true)
  })
})

describe('link e lista dos pedidos (spec 354 D1)', () => {
  function createLinkUseCase(input: {
    readonly record: ContractorProofExportRecord | null
    readonly scope?: ContractorScope
  }) {
    const signed: { expiresInSeconds: number; key: string }[] = []
    const queries: { id: string; userId: string }[] = []
    const useCase = createReadContractorProofExportLinkUseCase({
      bucket: 'bucket-1',
      clock: () => NOW,
      portal: { resolveScope: async () => input.scope ?? SCOPE },
      repository: {
        findForUser: async (params) => {
          queries.push({ id: params.id, userId: params.userId })
          return input.record
        },
      },
      storage: {
        createSignedDownload: async (params) => {
          signed.push({ expiresInSeconds: params.expiresInSeconds, key: params.key })
          return new URL('https://bucket.test/signed')
        },
      },
    })
    return { queries, signed, useCase }
  }

  test(`pedido pronto do próprio usuário gera link de ${CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS} s`, async () => {
    const { queries, signed, useCase } = createLinkUseCase({ record: exportRecord() })

    const link = await useCase({ context: CONTEXT, exportId: EXPORT_ID })

    expect(link.url).toBe('https://bucket.test/signed')
    expect(Date.parse(link.expiresAt) - NOW.getTime()).toBe(
      CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS * 1000,
    )
    expect(signed).toEqual([
      {
        expiresInSeconds: CONTRACTOR_PROOF_EXPORT_LINK_TTL_SECONDS,
        key: 'contractor-proof-exports/x.pdf',
      },
    ])
    expect(queries).toEqual([{ id: EXPORT_ID, userId: USER_ID }])
  })

  test('pedido de outro usuário ou de outra empresa (o repositório não acha) é 404', async () => {
    const { signed, useCase } = createLinkUseCase({ record: null })

    await expect(useCase({ context: CONTEXT, exportId: EXPORT_ID })).rejects.toBeInstanceOf(
      PortalProofExportNotFoundError,
    )
    expect(signed).toEqual([])
  })

  test.each(['pending', 'generating', 'failed', 'expired'] as const)(
    'pedido %s não gera link',
    async (status) => {
      const { signed, useCase } = createLinkUseCase({
        record: exportRecord({
          expiresAt: status === 'expired' ? NOW : null,
          failureCode: status === 'failed' ? 'X' : null,
          objectKey: null,
          readyAt: status === 'expired' ? NOW : null,
          status,
        }),
      })

      await expect(useCase({ context: CONTEXT, exportId: EXPORT_ID })).rejects.toBeInstanceOf(
        PortalProofExportNotFoundError,
      )
      expect(signed).toEqual([])
    },
  )

  test('arquivo vencido ainda marcado como pronto não gera link', async () => {
    const { signed, useCase } = createLinkUseCase({
      record: exportRecord({ expiresAt: new Date(NOW.getTime() - 1) }),
    })

    await expect(useCase({ context: CONTEXT, exportId: EXPORT_ID })).rejects.toBeInstanceOf(
      PortalProofExportNotFoundError,
    )
    expect(signed).toEqual([])
  })

  test('vínculo que mudou depois do pedido (assinatura do recorte) torna o link 404', async () => {
    const { signed, useCase } = createLinkUseCase({ record: exportRecord(), scope: OTHER_SCOPE })

    await expect(useCase({ context: CONTEXT, exportId: EXPORT_ID })).rejects.toBeInstanceOf(
      PortalProofExportNotFoundError,
    )
    expect(signed).toEqual([])
  })

  test('a lista é só do usuário do contexto e limitada', async () => {
    const calls: { companyId: string; limit: number; userId: string }[] = []
    const list = createListContractorProofExportsUseCase({
      repository: {
        listForUser: async (params) => {
          calls.push(params)
          return [exportRecord()]
        },
      },
    })

    const views = await list({ context: CONTEXT })

    expect(views).toHaveLength(1)
    expect(calls).toEqual([{ companyId: COMPANY_ID, limit: 20, userId: USER_ID }])
  })
})

describe('gerar de novo (spec 354 D1)', () => {
  function createRetry(record: ContractorProofExportRecord | null) {
    const { audits, repository, requests } = createRepository({ findForUser: async () => record })
    const { useCase: requestExport } = createRequestUseCase({ proofCount: 2, repository })
    const useCase = createRetryContractorProofExportUseCase({ repository, requestExport })
    return { audits, requests, useCase }
  }

  test.each(['failed', 'expired'] as const)(
    'pedido %s vira pedido novo com o mesmo filtro e deixa auditoria',
    async (status) => {
      const { audits, requests, useCase } = createRetry(
        exportRecord({
          failureCode: status === 'failed' ? 'STORAGE_UNAVAILABLE' : null,
          objectKey: null,
          status,
        }),
      )

      const result = await useCase({
        context: CONTEXT,
        correlationId: 'corr-9',
        exportId: EXPORT_ID,
      })

      expect(result.created).toBe(true)
      expect(requests).toHaveLength(1)
      expect(requests[0]?.filter.from).toBe(PERIOD.from.toISOString())
      expect(audits).toEqual([{ exportId: EXPORT_ID, newExportId: result.view.id }])
    },
  )

  test('pedido que ainda vale volta como está, sem pedido novo e sem auditoria', async () => {
    const { audits, requests, useCase } = createRetry(exportRecord())

    const result = await useCase({ context: CONTEXT, correlationId: 'c', exportId: EXPORT_ID })

    expect(result.created).toBe(false)
    expect(requests).toEqual([])
    expect(audits).toEqual([])
  })

  test('pedido que não é do usuário é 404', async () => {
    const { requests, useCase } = createRetry(null)

    await expect(
      useCase({ context: CONTEXT, correlationId: 'c', exportId: EXPORT_ID }),
    ).rejects.toBeInstanceOf(PortalProofExportNotFoundError)
    expect(requests).toEqual([])
  })
})

describe('faixa do número da nota no SQL da lista', () => {
  test('só número inteiro entra no cast e os dois limites são parâmetros; sem limite não há condição', async () => {
    const { PgDialect } = await import('drizzle-orm/pg-core')
    const { buildNumberRangeCondition } = await import(
      '../../src/contractor-portal/infrastructure/contractor-delivery-stage.support.js'
    )
    const rendered = new PgDialect().sqlToQuery(buildNumberRangeCondition(10, 20) as never)

    expect(buildNumberRangeCondition(undefined, undefined)).toBeUndefined()
    expect(rendered.sql).toContain(`~ '^[0-9]{1,9}$' then`)
    expect(rendered.sql).toContain('>= $1')
    expect(rendered.sql).toContain('<= $2')
    expect(rendered.params).toEqual([10, 20])
  })
})

describe('ZIP de vários PDFs prontos ("Baixar todos")', () => {
  const IDS = [
    '00000000-0000-4000-8000-000000000a03',
    '00000000-0000-4000-8000-000000000a01',
    '00000000-0000-4000-8000-000000000a02',
  ] as const

  function createArchiveUseCase(records: Record<string, ContractorProofExportRecord | null>) {
    const opened: string[] = []
    const useCase = createReadContractorProofExportArchiveUseCase({
      bucket: 'bucket-1',
      clock: () => NOW,
      portal: { resolveScope: async () => SCOPE },
      repository: { findForUser: async (params) => records[params.id] ?? null },
      storage: {
        getObjectStream: async ({ key }) => {
          opened.push(key)
          return new Response(new TextEncoder().encode(`%PDF-${key}`))
            .body as ReadableStream<Uint8Array>
        },
      },
    })
    return { opened, useCase }
  }

  const ready = (id: string, batch: number | undefined, key: string) =>
    exportRecord({
      filter: { batch, from: PERIOD.from.toISOString(), until: PERIOD.until.toISOString() },
      id,
      objectKey: key,
    })

  test('junta os PDFs prontos num ZIP, um arquivo por lote, na ordem do lote', async () => {
    const { opened, useCase } = createArchiveUseCase({
      [IDS[0]]: ready(IDS[0], 3, 'k3.pdf'),
      [IDS[1]]: ready(IDS[1], 1, 'k1.pdf'),
      [IDS[2]]: ready(IDS[2], 2, 'k2.pdf'),
    })

    const archive = await useCase({ context: CONTEXT, exportIds: [...IDS] })
    const files = unzipSync(new Uint8Array(await new Response(archive.stream).arrayBuffer()))

    expect(archive.fileName).toBe('comprovantes-20261203.zip')
    expect(Object.keys(files)).toEqual([
      'comprovantes-lote-1-20261203.pdf',
      'comprovantes-lote-2-20261203.pdf',
      'comprovantes-lote-3-20261203.pdf',
    ])
    expect(new TextDecoder().decode(files['comprovantes-lote-2-20261203.pdf'])).toBe('%PDF-k2.pdf')
    expect(opened).toEqual(['k1.pdf', 'k2.pdf', 'k3.pdf'])
  })

  test('um pedido que não pode ser baixado derruba o ZIP inteiro com 404, sem abrir nenhum arquivo', async () => {
    const notReady = [
      null,
      exportRecord({ id: IDS[1], status: 'generating' }),
      exportRecord({ expiresAt: new Date(NOW.getTime() - 1), id: IDS[1] }),
      exportRecord({ id: IDS[1], scopeSignature: 'outro-recorte' }),
    ]
    for (const second of notReady) {
      const { opened, useCase } = createArchiveUseCase({
        [IDS[0]]: ready(IDS[0], 1, 'k1.pdf'),
        [IDS[1]]: second,
      })

      await expect(
        useCase({ context: CONTEXT, exportIds: [IDS[0], IDS[1]] }),
      ).rejects.toBeInstanceOf(PortalProofExportNotFoundError)
      expect(opened).toEqual([])
    }
  })

  test('dois pedidos do mesmo lote não colidem no nome e o pedido sem lote sai por último', async () => {
    const { useCase } = createArchiveUseCase({
      [IDS[0]]: ready(IDS[0], 1, 'a.pdf'),
      [IDS[1]]: ready(IDS[1], 1, 'b.pdf'),
      [IDS[2]]: ready(IDS[2], undefined, 'c.pdf'),
    })

    const archive = await useCase({ context: CONTEXT, exportIds: [...IDS] })
    const names = Object.keys(
      unzipSync(new Uint8Array(await new Response(archive.stream).arrayBuffer())),
    )

    expect(names).toHaveLength(3)
    expect(new Set(names).size).toBe(3)
    expect(names.at(-1)).toBe('comprovantes-completo-20261203.pdf')
  })
})
