/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import en from '../../src/modules/company-settings/locales/companySettings.en.locale.json'
import pt from '../../src/modules/company-settings/locales/companySettings.locale.json'
import {
  COMPANY_SETTINGS_TAB_IDS,
  resolveCompanySettingsDataScope,
} from '../../src/modules/company-settings/shared/companySettingsTabs.service'
import {
  isProofExportRetryItem,
  isProofExportRow,
  PROOF_EXPORT_RETRY_OUTCOMES,
  PROOF_EXPORT_STATUSES,
} from '../../src/modules/company-settings/shared/proofExport.validation'
import {
  buildProofExportListPath,
  createProofExportClient,
  ProofExportRequestError,
} from '../../src/modules/company-settings/shared/proofExportClient.service'
import {
  buildProofExportCsv,
  fetchAllProofExportRows,
  PROOF_EXPORT_FETCH_PAGE_SIZE,
  PROOF_EXPORT_MAX_ROWS,
} from '../../src/modules/company-settings/shared/proofExportExport.service'
import {
  hasProofExportInProgress,
  isProofExportRetryable,
  proofExportPageCount,
  summarizeProofExportRetries,
} from '../../src/modules/company-settings/shared/proofExportPanel.service'

/** Spec 354 T1.7 — a aba "PDFs do portal", contra `GET /contractor-portal/proof-exports` e `POST .../retries`. */
const API_CONSTANT = '../../../api-transportada/src/shared/contractor-proof-export.constant.ts'
const API_TYPES =
  '../../../api-transportada/src/contractor-portal/application/contractor-proof-export.types.ts'
const WORKER_CONSTANT =
  '../../../worker-transportada/src/shared/contractor-proof-export.constant.ts'

const ROW = {
  contractorNames: 'Distribuidora Aurora',
  createdAt: '2026-12-03T10:00:00.000Z',
  expiresAt: null,
  failureCode: null,
  id: '0198a0a0-0000-7000-8000-000000000001',
  proofCount: 3,
  readyAt: null,
  requesterName: 'Marina Souza',
  status: 'pending',
}

function recordingClient(response: Response) {
  const requests: Request[] = []
  const client = createProofExportClient({
    apiUrl: 'https://api.test',
    fetch: (request) => {
      requests.push(request)
      return Promise.resolve(response)
    },
    getAccessToken: () => Promise.resolve('token'),
  })
  return { client, requests }
}

const LIST_QUERY = { from: '', page: 1, perPage: 20, search: '', status: '', to: '' } as const

describe('aba PDFs do portal', () => {
  test('está registrada como aba de Configurações e liga só a própria consulta', () => {
    expect(COMPANY_SETTINGS_TAB_IDS).toContain('proofExports')
    expect(resolveCompanySettingsDataScope('proofExports').portalProofExports).toBe(true)
    expect(resolveCompanySettingsDataScope('taxes').portalProofExports).toBe(false)
  })

  test('os estados, os motivos de falha e os resultados do reprocesso são os do servidor', () => {
    const constants = readFileSync(new URL(API_CONSTANT, import.meta.url), 'utf8')
    for (const status of PROOF_EXPORT_STATUSES) expect(constants).toContain(`'${status}'`)
    expect(PROOF_EXPORT_STATUSES).toHaveLength(5)
    const types = readFileSync(new URL(API_TYPES, import.meta.url), 'utf8')
    for (const outcome of PROOF_EXPORT_RETRY_OUTCOMES) expect(types).toContain(`'${outcome}'`)
    const worker = readFileSync(new URL(WORKER_CONSTANT, import.meta.url), 'utf8')
    const codes = [...worker.matchAll(/:\s*'([A-Z_]+)',/gu)].map((match) => match[1])
    for (const code of [
      'NO_PROOFS',
      'PDF_TOO_LARGE',
      'GENERATION_FAILED',
      'GENERATION_ABANDONED',
    ]) {
      expect(codes).toContain(code)
      for (const locale of [pt, en]) {
        expect(Object.keys(locale.proofExports.failure)).toContain(code)
      }
    }
  })

  test('a lista pede a página e só leva o filtro preenchido', async () => {
    expect(buildProofExportListPath(LIST_QUERY)).toBe(
      '/contractor-portal/proof-exports?page=1&perPage=20',
    )
    expect(
      buildProofExportListPath({
        ...LIST_QUERY,
        from: '2026-11-01',
        status: 'failed',
        search: '  Aurora ',
        to: '2026-11-30',
      }),
    ).toBe(
      '/contractor-portal/proof-exports?page=1&perPage=20&search=Aurora&status=failed&from=2026-11-01&to=2026-11-30',
    )
    const { client, requests } = recordingClient(
      Response.json({ data: [ROW], pagination: { page: 1, perPage: 20, total: 41 } }),
    )

    const page = await client.list(LIST_QUERY)

    expect(page.total).toBe(41)
    expect(page.rows).toHaveLength(1)
    expect(requests[0]?.headers.get('authorization')).toBe('Bearer token')
    expect(proofExportPageCount(41, 20)).toBe(3)
    expect(proofExportPageCount(0, 20)).toBe(1)
  })

  test('resposta fora do contrato e recusa viram erro tipado, nunca lista vazia', async () => {
    const malformed = recordingClient(
      Response.json({
        data: [{ ...ROW, status: 'weird' }],
        pagination: { page: 1, perPage: 20, total: 1 },
      }),
    )
    const forbidden = recordingClient(new Response(null, { status: 403 }))

    const first = await malformed.client.list(LIST_QUERY).catch((error: unknown) => error)
    const second = await forbidden.client.list(LIST_QUERY).catch((error: unknown) => error)

    expect(first).toBeInstanceOf(ProofExportRequestError)
    expect((second as ProofExportRequestError).failure).toBe('forbidden')
    expect(isProofExportRow({ ...ROW, status: 'weird' })).toBe(false)
    expect(isProofExportRow(ROW)).toBe(true)
  })

  test('o reprocesso em massa manda os ids e resume o resultado por item', async () => {
    const items = [
      { id: 'a', newId: 'a2', outcome: 'requeued' },
      { id: 'b', newId: null, outcome: 'not_retryable' },
      { id: 'c', newId: null, outcome: 'not_found' },
      { id: 'd', newId: 'd2', outcome: 'requeued' },
    ]
    const { client, requests } = recordingClient(Response.json({ data: items }))

    const result = await client.retry(['a', 'b', 'c', 'd'])

    expect(new URL(requests[0]?.url ?? '').pathname).toBe(
      '/contractor-portal/proof-exports/retries',
    )
    expect(requests[0]?.method).toBe('POST')
    expect(JSON.parse(await requests[0]!.text())).toEqual({ ids: ['a', 'b', 'c', 'd'] })
    expect(summarizeProofExportRetries(result)).toEqual({
      not_found: 1,
      not_retryable: 1,
      requeued: 2,
    })
    expect(isProofExportRetryItem({ id: 'a', newId: null, outcome: 'done' })).toBe(false)
  })

  test('só falhou e expirou entram na seleção; a lista se atualiza só com pedido em andamento', () => {
    const row = (status: (typeof PROOF_EXPORT_STATUSES)[number]) => ({ ...ROW, status })

    expect(PROOF_EXPORT_STATUSES.filter((status) => isProofExportRetryable(row(status)))).toEqual([
      'failed',
      'expired',
    ])
    expect(hasProofExportInProgress([row('ready'), row('failed')])).toBe(false)
    expect(hasProofExportInProgress([row('ready'), row('generating')])).toBe(true)
    expect(hasProofExportInProgress([row('pending')])).toBe(true)
  })

  test('as duas línguas trazem a aba e todas as chaves do painel', () => {
    for (const locale of [pt, en]) {
      expect(locale.tabs.proofExports).toBeTruthy()
      for (const status of PROOF_EXPORT_STATUSES) {
        expect(locale.proofExports.statusValue[status]).toBeTruthy()
      }
      expect(Object.keys(locale.proofExports.failure)).toContain('UNKNOWN')
    }
    expect(Object.keys(pt.proofExports).sort()).toEqual(Object.keys(en.proofExports).sort())
  })

  test('o painel só sobe com settings.manage e a página não tem controle nativo de data', () => {
    const panel = readFileSync(
      new URL(
        '../../src/modules/company-settings/components/ProofExportsPanel.component.tsx',
        import.meta.url,
      ),
      'utf8',
    )
    expect(panel).toContain('if (!canManage) return null')
    expect(panel).toContain('enabled: canManage')
    expect(panel).not.toContain('type="date"')
  })

  test('o CSV leva as colunas da tela e escapa fórmula e aspas no nome do cliente', () => {
    const csv = buildProofExportCsv({
      labels: {
        header: {
          contractor: 'Cliente',
          proofCount: 'Comprovantes',
          reason: 'Motivo',
          requestedAt: 'Pedido em',
          requester: 'Pedido por',
          status: 'Situação',
        },
        reason: () => '',
        status: () => 'Pronto',
      },
      rows: [{ ...ROW, contractorNames: '=1+1', requesterName: 'Ana "A" Lima', status: 'ready' }],
    })
    const lines = csv.replace('\ufeff', '').trim().split('\r\n')

    expect(lines[0]).toBe('"Pedido em";"Cliente";"Pedido por";"Situação";"Comprovantes";"Motivo"')
    expect(lines[1]).toContain(`;"'=1+1";"Ana ""A"" Lima";"Pronto";"3";""`)
  })

  test('"todos do filtro" junta as páginas de 100 em 100 e respeita o teto', async () => {
    const requested: number[] = []
    const list = (query: { page: number; perPage: number }) => {
      requested.push(query.page)
      const rows = Array.from({ length: 100 }, (_, index) => ({
        ...ROW,
        id: `${query.page}-${index}`,
      }))
      return Promise.resolve({ page: query.page, perPage: query.perPage, rows, total: 250 })
    }

    const rows = await fetchAllProofExportRows({
      list: list as never,
      query: { ...LIST_QUERY, page: 3, search: 'aurora' },
    })

    expect(PROOF_EXPORT_FETCH_PAGE_SIZE).toBe(100)
    expect([...requested].sort()).toEqual([1, 2, 3])
    expect(rows).toHaveLength(300)
    const capped = await fetchAllProofExportRows({
      list: (query: { page: number }) => {
        requested.push(query.page)
        return Promise.resolve({ page: query.page, perPage: 100, rows: [], total: 999_999 })
      },
      query: LIST_QUERY,
    })
    expect(capped).toHaveLength(0)
    expect(Math.max(...requested)).toBe(PROOF_EXPORT_MAX_ROWS / PROOF_EXPORT_FETCH_PAGE_SIZE)
  })

  test('a busca vem antes dos filtros e a exportação oferece os dois formatos e os dois escopos', () => {
    const panel = readFileSync(
      new URL(
        '../../src/modules/company-settings/components/ProofExportsPanel.component.tsx',
        import.meta.url,
      ),
      'utf8',
    )
    expect(panel.indexOf("'proofExports.filter.search'")).toBeLessThan(
      panel.indexOf("'proofExports.filter.status'"),
    )
    expect(panel).toContain("runExport('all')")
    expect(panel).toContain("runExport('page')")
    expect(panel).toContain("'excel'")
  })
})
