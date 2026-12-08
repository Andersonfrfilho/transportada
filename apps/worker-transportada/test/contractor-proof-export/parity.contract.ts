/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: o worker tem cópia por valor do que a API grava e lê (constantes, colunas, textos e
 * condições de situação em SQL). Cada cópia é cobrada contra o texto da API: divergência é PDF com
 * notas ou textos diferentes dos da tela, e nada falha para avisar.
 */
import { readFile } from 'node:fs/promises'

import { describe, expect, test } from 'bun:test'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'

import { buildProofInfoLines } from '../../src/contractor-proof-export/domain/contractor-proof-export-lines.policy.js'
import {
  IS_DELIVERED,
  IS_IN_TRANSIT,
  IS_LOADING,
  IS_RETURNED,
  IS_WAITING,
  PRIORITY_RANK,
  buildLateCondition,
  buildNumberRangeCondition,
} from '../../src/contractor-proof-export/infrastructure/contractor-proof-stage.sql.js'
import * as workerConstants from '../../src/shared/contractor-proof-export.constant.js'

const API_SRC = new URL('../../../api-transportada/src/', import.meta.url)
const WORKER_SRC = new URL('../../src/', import.meta.url)
const GOLDEN = new URL('./proof-pdf-lines.golden.json', import.meta.url)
const dialect = new PgDialect()
const PARAMETER = '<param>'

async function read(base: URL, path: string): Promise<string> {
  return readFile(new URL(path, base), 'utf8')
}

/** O texto de uma `export const NAME` até a próxima declaração exportada ou linha em branco. */
function declarationOf(source: string, name: string): string {
  const start = source.indexOf(`export const ${name}`)
  expect(start).toBeGreaterThanOrEqual(0)
  const rest = source.slice(start + 1)
  const end = rest.search(/\n(?:export |\n)/u)
  return (end === -1 ? rest : rest.slice(0, end)).trim()
}

const SHARED_CONSTANTS = [
  'CONTRACTOR_PROOF_EXPORT_STATUS',
  'CONTRACTOR_PROOF_EXPORT_SCOPE_KIND',
  'CONTRACTOR_PROOF_EXPORT_OUTBOX_EVENT',
  'CONTRACTOR_PROOF_EXPORT_MAX_PROOFS',
  'CONTRACTOR_PROOF_EXPORT_MAX_SCANNED_NOTES',
  'CONTRACTOR_PROOF_EXPORT_RETENTION_DAYS',
  'CONTRACTOR_PROOF_EXPORT_MAX_ATTEMPTS',
  'CONTRACTOR_PROOF_EXPORT_OBJECT_PREFIX',
] as const

describe('constantes do pedido de PDF do portal (spec 354 D1)', () => {
  test('cada constante compartilhada tem exatamente a declaração da API', async () => {
    const [worker, api] = await Promise.all([
      read(WORKER_SRC, 'shared/contractor-proof-export.constant.ts'),
      read(API_SRC, 'shared/contractor-proof-export.constant.ts'),
    ])
    for (const name of SHARED_CONSTANTS) {
      expect(declarationOf(worker, name)).toBe(declarationOf(api, name))
    }
  })

  test('as tentativas do worker cabem no limite que a API grava na coluna', () => {
    expect(workerConstants.CONTRACTOR_PROOF_EXPORT_MAX_ATTEMPTS).toBe(5)
  })
})

const COLUMN_LINE = /^\s+(\w+): (\w+)\((?:'([a-z_]+)')?/u

/** `proofCount: integer('proof_count')` → `proofCount|integer|proof_count`, por tabela. */
function columnsOf(source: string): Map<string, string[]> {
  const tables = new Map<string, string[]>()
  let current: string[] | undefined
  for (const line of source.split('\n')) {
    const table = /pgTable\(\s*'([a-z_]+)'/u.exec(line) ?? /^\s+'([a-z_]+)',$/u.exec(line)
    if (table?.[1] !== undefined && /pgTable\(|^\s+'[a-z_]+',$/u.test(line)) {
      if (!tables.has(table[1])) tables.set(table[1], [])
      current = tables.get(table[1])
      continue
    }
    const column = COLUMN_LINE.exec(line)
    if (column !== null && current !== undefined && !/^\s+(?:foreignKey|check|index)/u.test(line)) {
      current.push(`${column[1]}|${column[2]}|${column[3] ?? ''}`)
    }
  }
  return tables
}

describe('colunas do pedido e da outbox (spec 354 D1)', () => {
  test('toda coluna que o worker declara é a que a API migra, com o mesmo tipo e nome', async () => {
    const [worker, api] = await Promise.all([
      read(WORKER_SRC, 'database/contractor-proof-export.schema.ts'),
      read(API_SRC, 'database/contractor-proof-export.schema.ts'),
    ])
    const workerTables = columnsOf(worker)
    const apiTables = columnsOf(api)
    expect([...workerTables.keys()].sort()).toEqual([
      'contractor_proof_export_outbox',
      'contractor_proof_exports',
    ])
    for (const [table, columns] of workerTables) {
      expect(columns.length).toBeGreaterThanOrEqual(15)
      const apiColumns = new Set(apiTables.get(table))
      for (const column of columns) expect(apiColumns.has(column)).toBeTrue()
      expect(apiColumns.size).toBe(columns.length)
    }
  })
})

/** A coluna do drizzle da API (`${tripDocuments.deliveredAt}`) como o SQL cru do worker a escreve. */
const API_COLUMN_SQL: Readonly<Record<string, string>> = {
  'tripDocuments.deliveredAt': 'trip_documents.delivered_at',
  'tripDocuments.returnedAt': 'trip_documents.returned_at',
  'tripDocuments.updatedAt': 'trip_documents.updated_at',
  'tripStops.estimatedArrivalAt': 'trip_stops.estimated_arrival_at',
  'trips.status': 'trips.status',
  separation: 'trip_documents.separation_status',
}

function templateOf(source: string, name: string): string {
  const pattern = new RegExp(
    `(?:export )?const ${name}(?:: SQL(?:<number>)?)? = sql(?:<number>)?\`([^\`]*)\``,
    'u',
  )
  const match = pattern.exec(source)
  expect(match).not.toBeNull()
  return match?.[1] ?? ''
}

/** Resolve `${...}` do texto da API: colunas pelo mapa, fragmentos nomeados recursivamente. */
function resolveApiTemplate(source: string, name: string): string {
  return templateOf(source, name).replace(/\$\{([^}]+)\}/gu, (_whole, reference: string) => {
    const column = API_COLUMN_SQL[reference]
    if (column !== undefined) return column
    return resolveApiTemplate(source, reference)
  })
}

function renderWorker(fragment: SQL): string {
  return dialect.sqlToQuery(fragment).sql
}

describe('condições de situação do filtro (spec 354 D1, paridade com a lista do portal)', () => {
  test('cada condição em SQL do worker é a mesma que a API escreve', async () => {
    const api = await read(
      API_SRC,
      'contractor-portal/infrastructure/contractor-delivery-stage.support.ts',
    )
    const pairs: ReadonlyArray<readonly [string, SQL]> = [
      ['IS_RETURNED', IS_RETURNED],
      ['IS_DELIVERED', IS_DELIVERED],
      ['IS_IN_TRANSIT', IS_IN_TRANSIT],
      ['IS_LOADING', IS_LOADING],
      ['IS_WAITING', IS_WAITING],
      ['PRIORITY_RANK', PRIORITY_RANK],
    ]
    for (const [name, fragment] of pairs) {
      expect(renderWorker(fragment)).toBe(resolveApiTemplate(api, name))
    }
  })

  test('a condição de atraso é a mesma, com o instante como parâmetro nos dois lados', async () => {
    const api = await read(
      API_SRC,
      'contractor-portal/infrastructure/contractor-delivery-stage.support.ts',
    )
    const late = /buildLateCondition\(now: Date\): SQL \{\s*return sql`([^`]*)`/u.exec(api)?.[1]
    expect(late).toBeDefined()
    const apiText = (late ?? '')
      .replace(/\$\{now\.toISOString\(\)\}::timestamptz/gu, () => PARAMETER)
      .replace(/\$\{([A-Z_]+)\}/gu, (_whole, name: string) => resolveApiTemplate(api, name))
      .replace(/\$\{tripStops\.estimatedArrivalAt\}/gu, 'trip_stops.estimated_arrival_at')
      .replace(/\$\{tripDocuments\.deliveredAt\}/gu, 'trip_documents.delivered_at')
    const workerText = renderWorker(
      buildLateCondition(new Date('2026-12-03T00:00:00.000Z')),
    ).replace(/\$\d+::timestamptz/gu, () => PARAMETER)
    expect(workerText).toBe(apiText)
  })
})

type GoldenCase = {
  readonly createdAt: string
  readonly index: number
  readonly kind: 'cargo' | 'photo' | 'signature'
  readonly lines: readonly string[]
  readonly name: string
  readonly note: {
    readonly deliveredAt: string | null
    readonly number: string
    readonly recipientName: string | null
    readonly returnedAt: string | null
    readonly series: string
  }
  readonly total: number
}

describe('faixa do número da nota (paridade com a lista do portal)', () => {
  test('o cast é o mesmo texto nos dois lados, e a faixa sai com os dois limites', async () => {
    const api = await read(
      API_SRC,
      'contractor-portal/infrastructure/contractor-delivery-stage.support.ts',
    )
    const value = /const value = sql`([^`]*)`/u.exec(api)?.[1]
    expect(value).toBeDefined()
    const apiText = (value ?? '').replaceAll('${nfeDocuments.number}', 'nfe_documents.number')
    const rendered = renderWorker(buildNumberRangeCondition(100, 200) as SQL)
    expect(rendered).toContain(apiText)
    expect(rendered).toBe(`${apiText} >= $1 and ${apiText} <= $2`)
  })

  test('sem limite nenhum não há condição, e um lado só filtra um lado', () => {
    expect(buildNumberRangeCondition(undefined, undefined)).toBeUndefined()
    expect(renderWorker(buildNumberRangeCondition(undefined, 9) as SQL)).toContain('<= ')
    expect(renderWorker(buildNumberRangeCondition(undefined, 9) as SQL)).not.toContain('>= ')
  })
})

describe('linhas de cada bloco do PDF (spec 354 D1, golden compartilhado com a API)', () => {
  test('o worker monta exatamente as linhas do golden', async () => {
    const golden = JSON.parse(await readFile(GOLDEN, 'utf8')) as { cases: GoldenCase[] }
    expect(golden.cases.length).toBeGreaterThanOrEqual(3)
    for (const entry of golden.cases) {
      const { note } = entry
      const lines = buildProofInfoLines({
        index: entry.index,
        proof: {
          createdAt: new Date(entry.createdAt),
          kind: entry.kind,
          nfeDocumentId: 'document',
          note: {
            deliveredAt: note.deliveredAt === null ? null : new Date(note.deliveredAt),
            nfeDocumentId: 'document',
            number: note.number,
            recipientName: note.recipientName,
            returnedAt: note.returnedAt === null ? null : new Date(note.returnedAt),
            series: note.series,
          },
          original: { bucket: 'bucket', mimeType: 'image/jpeg', objectKey: 'key' },
        },
        total: entry.total,
      })
      expect(lines).toEqual(entry.lines)
    }
  })
})
