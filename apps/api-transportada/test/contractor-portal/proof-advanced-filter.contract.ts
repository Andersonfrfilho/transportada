/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { readFileSync, writeFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'
import { PgDialect } from 'drizzle-orm/pg-core'

import { assertAdvancedFilterWithinScope } from '../../src/contractor-portal/application/assert-advanced-filter-scope.js'
import {
  ADVANCED_FIELD_TYPE,
  ADVANCED_OPERATORS_BY_TYPE,
  parseAdvancedFilter,
} from '../../src/contractor-portal/domain/contractor-proof-advanced-filter.policy.js'
import type { AdvancedFilterModel } from '../../src/contractor-portal/domain/contractor-proof-advanced-filter.policy.js'
import { buildAdvancedFilterCondition } from '../../src/contractor-portal/infrastructure/contractor-proof-advanced-filter.sql.js'
import { parseAdvanced } from '../../src/contractor-portal/presentation/contractor-proof-export.routes.js'
import { ApiError } from '../../src/shared/api.error.js'

const GOLDEN = new URL('./proof-advanced-filter.golden.json', import.meta.url)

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

/** Um grupo por campo com todos os operadores dele, o que cobre cada ramo do SQL. */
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

function render(model: AdvancedFilterModel): { sql: string; params: readonly unknown[] } {
  const { params, sql } = new PgDialect().sqlToQuery(buildAdvancedFilterCondition(model))
  return { params, sql }
}

describe('filtro avançado do PDF de comprovantes (E/OU)', () => {
  test('o SQL de todos os campos e operadores é o golden compartilhado com o worker', () => {
    const rendered = render(everyOperatorModel())
    if (process.env.UPDATE_GOLDEN === '1')
      writeFileSync(GOLDEN, `${JSON.stringify(rendered, null, 2)}\n`)
    expect(rendered).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')))
  })

  test('data de emissão compara o dia de Brasília e CNPJ do emitente olha só o emitente', () => {
    const { params, sql } = render({
      connector: 'and',
      groups: [
        {
          connector: 'and',
          conditions: [
            { field: 'issuedAt', operator: 'gte', value: '2026-11-01' },
            { field: 'emitterTaxId', operator: 'neq', value: '12345678000199' },
          ],
        },
      ],
    })
    expect(sql).toContain("at time zone 'America/Sao_Paulo'")
    expect(sql).toContain("p.role = 'emitter'")
    expect(sql).toContain('not (exists')
    expect(params).toContain('2026-11-01')
    expect(params).toContain('12345678000199')
    expect(
      parseAdvancedFilter({
        connector: 'and',
        groups: [
          {
            connector: 'and',
            conditions: [{ field: 'issuedAt', operator: 'eq', value: '2028-02-29' }],
          },
        ],
      }),
    ).not.toBeNull()
  })

  test('E dentro do grupo e OU entre grupos viram parênteses em cada nível', () => {
    const { sql } = render({
      connector: 'or',
      groups: [
        {
          connector: 'and',
          conditions: [
            { field: 'number', operator: 'gte', value: '10' },
            { field: 'totalAmount', operator: 'lt', value: '99.9' },
          ],
        },
        { connector: 'and', conditions: [{ field: 'series', operator: 'eq', value: '2' }] },
      ],
    })
    expect(sql).toContain(') and (')
    expect(sql).toContain(') or (')
    expect(sql).toMatch(/^\(\(\(/u)
  })

  test('o texto livre é parâmetro com % e _ escapados, nunca concatenado', () => {
    const { params, sql } = render({
      connector: 'and',
      groups: [
        {
          connector: 'and',
          conditions: [{ field: 'recipientName', operator: 'contains', value: "a%b_c'; drop" }],
        },
      ],
    })
    expect(sql).not.toContain('drop')
    expect(params).toContain("%a\\%b\\_c'; drop%")
  })

  test('o modelo é validado: campo, operador, valor e tamanho fora da lista são recusados', () => {
    const ok = {
      connector: 'and',
      groups: [{ connector: 'or', conditions: [{ field: 'number', operator: 'eq', value: '5' }] }],
    }
    expect(parseAdvancedFilter(ok)).not.toBeNull()
    const bad: unknown[] = [
      { ...ok, extra: 1 },
      { connector: 'x', groups: ok.groups },
      { connector: 'and', groups: [] },
      { connector: 'and', groups: [{ connector: 'and', conditions: [] }] },
      mutate(ok, { field: 'status' }),
      mutate(ok, { operator: 'contains' }),
      mutate(ok, { value: '05' }),
      mutate(ok, { field: 'emitterState', operator: 'eq', value: 'sp' }),
      mutate(ok, { field: 'totalAmount', operator: 'eq', value: '1,5' }),
      mutate(ok, { field: 'recipientName', operator: 'contains', value: ' ' }),
      mutate(ok, { field: 'contractor', operator: 'eq', value: '123' }),
      mutate(ok, { field: 'issuedAt', operator: 'eq', value: '2026-02-31' }),
      mutate(ok, { field: 'issuedAt', operator: 'eq', value: '30/11/2026' }),
      mutate(ok, { field: 'issuedAt', operator: 'contains', value: '2026-11-30' }),
      mutate(ok, { field: 'emitterTaxId', operator: 'eq', value: '12345678901' }),
      mutate(ok, { field: 'emitterTaxId', operator: 'gt', value: '12345678000199' }),
      { connector: 'and', groups: Array.from({ length: 6 }, () => ok.groups[0]) },
      mutate(ok, { field: 'recipientName', operator: 'contains', value: 'a\u0000b' }),
      'texto',
      null,
    ]
    for (const candidate of bad) expect(parseAdvancedFilter(candidate)).toBeNull()
  })

  test('a rota lê o JSON do parâmetro advanced e recusa JSON quebrado ou grande demais', () => {
    const model: AdvancedFilterModel = {
      connector: 'and',
      groups: [{ connector: 'and', conditions: [{ field: 'series', operator: 'eq', value: '1' }] }],
    }
    expect(
      parseAdvanced(new URLSearchParams({ advanced: JSON.stringify(model) })).advanced,
    ).toEqual(model)
    expect(parseAdvanced(new URLSearchParams())).toEqual({})
    expect(() => parseAdvanced(new URLSearchParams({ advanced: '{' }))).toThrow(ApiError)
    expect(() => parseAdvanced(new URLSearchParams({ advanced: 'x'.repeat(7000) }))).toThrow(
      ApiError,
    )
  })

  test('contratante só vale para CNPJ/CPF a que a conta está vinculada', () => {
    const model = parseAdvancedFilter({
      connector: 'and',
      groups: [
        {
          connector: 'and',
          conditions: [{ field: 'contractor', operator: 'eq', value: '12345678000199' }],
        },
      ],
    }) as AdvancedFilterModel
    expect(() => assertAdvancedFilterWithinScope(model, ['12345678000199'])).not.toThrow()
    expect(() => assertAdvancedFilterWithinScope(model, ['99999999000199'])).toThrow(ApiError)
    expect(() => assertAdvancedFilterWithinScope(undefined, [])).not.toThrow()
  })
})

function mutate(
  base: { groups: { conditions: object[] }[] },
  change: Record<string, string>,
): unknown {
  return {
    connector: 'and',
    groups: [{ connector: 'and', conditions: [{ ...base.groups[0]?.conditions[0], ...change }] }],
  }
}
