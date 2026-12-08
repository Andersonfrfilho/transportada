/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * ⚠️ Cópia por valor, em SQL, de `contractor-proof-advanced-filter.sql.ts` da API/worker: o modelo (grupos E/OU)
 * vira uma condição sobre `nfe_documents`, sempre com parâmetros. O golden compartilhado prende os dois lados.
 */
import { sql, type SQL } from 'drizzle-orm'

import { ADVANCED_FIELD_TYPE } from '../domain/contractor-proof-advanced-filter.policy.js'
import type {
  AdvancedFilterCondition,
  AdvancedFilterModel,
} from '../domain/contractor-proof-advanced-filter.policy.js'

const OPERATOR_SQL = {
  eq: sql`=`,
  gt: sql`>`,
  gte: sql`>=`,
  lt: sql`<`,
  lte: sql`<=`,
  neq: sql`<>`,
} as const

const NUMBER_VALUE = sql`(case when nfe_documents.number ~ '^[0-9]{1,9}$' then nfe_documents.number::integer end)`

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/gu, (character) => `\\${character}`)
}

function participantExists(role: 'emitter' | 'recipient', predicate: SQL): SQL {
  return sql`exists (select 1 from nfe_participants p where p.company_id = nfe_documents.company_id and p.document_id = nfe_documents.id and p.role = ${sql.raw(`'${role}'`)} and (${predicate}))`
}

function addressExists(role: 'emitter' | 'recipient', predicate: SQL): SQL {
  return sql`exists (select 1 from nfe_participants p join nfe_addresses a on a.company_id = p.company_id and a.participant_id = p.id where p.company_id = nfe_documents.company_id and p.document_id = nfe_documents.id and p.role = ${sql.raw(`'${role}'`)} and (${predicate}))`
}

function textMatches(expression: SQL, operator: string, value: string): SQL {
  const positive =
    operator === 'contains' || operator === 'notContains'
      ? sql`${expression} ilike ${`%${escapeLike(value)}%`}`
      : sql`lower(${expression}) = lower(${value})`
  return positive
}

function isNegative(operator: string): boolean {
  return operator === 'neq' || operator === 'notContains'
}

function negateIf(condition: SQL, negative: boolean): SQL {
  return negative ? sql`not (${condition})` : condition
}

function participantText(
  role: 'emitter' | 'recipient',
  field: string,
  c: AdvancedFilterCondition,
): SQL {
  const negative = isNegative(c.operator)
  if (field === 'Name') {
    const name = sql`(${textMatches(sql`p.legal_name`, c.operator, c.value)} or ${textMatches(sql`p.trade_name`, c.operator, c.value)})`
    return negateIf(participantExists(role, name), negative)
  }
  const column =
    field === 'Address'
      ? sql`concat_ws(' ', a.street, a.number, a.district)`
      : field === 'City'
        ? sql`a.city`
        : sql`a.state`
  return negateIf(addressExists(role, textMatches(column, c.operator, c.value)), negative)
}

function conditionSql(c: AdvancedFilterCondition): SQL {
  const type = ADVANCED_FIELD_TYPE[c.field]
  if (type === 'number') {
    return sql`${NUMBER_VALUE} ${OPERATOR_SQL[c.operator as keyof typeof OPERATOR_SQL]} ${Number(c.value)}`
  }
  if (type === 'amount') {
    return sql`nfe_documents.total_value ${OPERATOR_SQL[c.operator as keyof typeof OPERATOR_SQL]} ${c.value}::numeric`
  }
  if (type === 'date') {
    return sql`(nfe_documents.issued_at at time zone 'America/Sao_Paulo')::date ${OPERATOR_SQL[c.operator as keyof typeof OPERATOR_SQL]} ${c.value}::date`
  }
  if (type === 'cnpj') {
    return negateIf(participantExists('emitter', sql`p.tax_id = ${c.value}`), c.operator === 'neq')
  }
  if (type === 'series') {
    return sql`nfe_documents.series ${OPERATOR_SQL[c.operator as keyof typeof OPERATOR_SQL]} ${c.value}`
  }
  if (type === 'taxId') {
    const found = sql`exists (select 1 from nfe_participants p where p.company_id = nfe_documents.company_id and p.document_id = nfe_documents.id and p.role in ('emitter', 'recipient') and p.tax_id = ${c.value})`
    return negateIf(found, c.operator === 'neq')
  }
  const role = c.field.startsWith('emitter') ? 'emitter' : 'recipient'
  return participantText(role, c.field.replace(/^(emitter|recipient)/u, ''), c)
}

/** E/OU entre condições do grupo e entre grupos; cada nível entre parênteses para a precedência nunca mudar. */
export function buildAdvancedFilterCondition(model: AdvancedFilterModel): SQL {
  const groups = model.groups.map((group) => {
    const parts = group.conditions.map((condition) => sql`(${conditionSql(condition)})`)
    return sql`(${sql.join(parts, group.connector === 'and' ? sql` and ` : sql` or `)})`
  })
  return sql`(${sql.join(groups, model.connector === 'and' ? sql` and ` : sql` or `)})`
}
