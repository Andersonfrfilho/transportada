/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.2: a cidade que o assistente entendeu, comparada com o endereço do destinatário sem acento, caixa nem
 * pontuação — "São José do Rio Preto" casa "SAO JOSE DO RIO PRETO". O banco não tem `unaccent` (T2.1), então o SQL
 * troca as letras acentuadas por `translate` e o TypeScript tira as marcas por NFD: os dois lados dão a mesma chave.
 */
import { sql } from 'drizzle-orm'
import type { AnyColumn, SQL } from 'drizzle-orm'

import { nfeAddresses } from '../../database/nfe.schema.js'

// Literais fixos (nunca do usuário) inlinados: como parâmetro, o GROUP BY não reconheceria a expressão do SELECT.
const ACCENTED = sql.raw(`'áàâãäåéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ'`)
const PLAIN = sql.raw(`'aaaaaaeeeeiiiiooooouuuucnaaaaaaeeeeiiiiooooouuuucn'`)
const NOT_ALPHANUMERIC = sql.raw(`'[^a-z0-9]+'`)

export function toAssistantCityKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim()
}

export function assistantCityKeySql(city: SQL | AnyColumn): SQL<string> {
  return sql<string>`btrim(regexp_replace(lower(translate(coalesce(${city}, ''), ${ACCENTED}, ${PLAIN})), ${NOT_ALPHANUMERIC}, ' ', 'g'))`
}

export function assistantStateSql(state: SQL | AnyColumn): SQL<string> {
  return sql<string>`upper(btrim(coalesce(${state}, '')))`
}

/** O endereço do destinatário (`nfe_addresses` já juntado por quem chama) é desta cidade e UF. */
export function buildAssistantCityCondition(city: {
  readonly name: string
  readonly state: string
}): SQL {
  return sql`(${assistantCityKeySql(nfeAddresses.city)} = ${toAssistantCityKey(city.name)} and ${assistantStateSql(nfeAddresses.state)} = ${city.state.trim().toUpperCase()})`
}
