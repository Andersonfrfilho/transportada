/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'
import { PgDialect } from 'drizzle-orm/pg-core'

import {
  ADVANCED_FIELD_TYPE,
  ADVANCED_OPERATORS_BY_TYPE,
  parseAdvancedFilter,
} from '../../src/contractor-proof-export/domain/contractor-proof-advanced-filter.policy.js'
import type { AdvancedFilterModel } from '../../src/contractor-proof-export/domain/contractor-proof-advanced-filter.policy.js'
import { buildAdvancedFilterCondition } from '../../src/contractor-proof-export/infrastructure/contractor-proof-advanced-filter.sql.js'

const GOLDEN = new URL('./proof-advanced-filter.golden.json', import.meta.url)
const API_GOLDEN = new URL(
  '../../../api-transportada/test/contractor-portal/proof-advanced-filter.golden.json',
  import.meta.url,
)

const VALUE_BY_TYPE = {
  amount: '1500.5',
  cnpj: '12345678000199',
  date: '2026-11-30',
  number: '48000',
  series: '1',
  state: 'SP',
  taxId: '12345678000199',
  text: 'Franca_%',
} as const

function everyOperatorModel(): AdvancedFilterModel {
  return {
    connector: 'or',
    groups: Object.entries(ADVANCED_FIELD_TYPE).map(([field, type]) => ({
      connector: 'and',
      conditions: ADVANCED_OPERATORS_BY_TYPE[type].map((operator) => ({
        field: field as keyof typeof ADVANCED_FIELD_TYPE,
        operator: operator as 'eq',
        value: VALUE_BY_TYPE[type],
      })),
    })),
  }
}

describe('filtro avançado do PDF de comprovantes no worker (paridade com a API)', () => {
  test('o SQL de todos os campos e operadores é o golden, e o golden é o mesmo da API', () => {
    const { params, sql } = new PgDialect().sqlToQuery(
      buildAdvancedFilterCondition(everyOperatorModel()),
    )
    expect({ params, sql }).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')))
    expect(readFileSync(GOLDEN, 'utf8')).toBe(readFileSync(API_GOLDEN, 'utf8'))
  })

  test('o worker valida o modelo como a API: o que a API recusaria não vira SQL', () => {
    expect(parseAdvancedFilter({ connector: 'and', groups: [] })).toBeNull()
    expect(
      parseAdvancedFilter({
        connector: 'and',
        groups: [
          { connector: 'and', conditions: [{ field: 'status', operator: 'eq', value: 'x' }] },
        ],
      }),
    ).toBeNull()
  })

  test('a política e o construtor de SQL são cópias exatas das da API', () => {
    const pairs: ReadonlyArray<readonly [string, string]> = [
      [
        '../../src/contractor-proof-export/domain/contractor-proof-advanced-filter.policy.ts',
        '../../../api-transportada/src/contractor-portal/domain/contractor-proof-advanced-filter.policy.ts',
      ],
      [
        '../../src/contractor-proof-export/infrastructure/contractor-proof-advanced-filter.sql.ts',
        '../../../api-transportada/src/contractor-portal/infrastructure/contractor-proof-advanced-filter.sql.ts',
      ],
    ]
    for (const [worker, api] of pairs) {
      expect(readFileSync(new URL(worker, import.meta.url), 'utf8')).toBe(
        readFileSync(new URL(api, import.meta.url), 'utf8'),
      )
    }
  })
})
