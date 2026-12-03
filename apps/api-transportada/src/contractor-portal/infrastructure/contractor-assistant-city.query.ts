/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.2: as cidades dos destinatários do recorte (todo o histórico), para o motor reconhecer cidade só do
 * próprio contratante. Mesma base dos agregados (`withContractorScope` + `withRecipient`): nenhuma condição copiada.
 */
import { sql } from 'drizzle-orm'

import { nfeAddresses, nfeDocuments } from '../../database/nfe.schema.js'
import type { AssistantCity } from '../domain/assistant/assistant.types.js'
import { assistantStateSql } from './contractor-assistant-city.support.js'
import { withRecipient } from './contractor-delivery-breakdown.query.js'
import {
  withContractorScope,
  type ContractorScopeDatabase as Database,
  type ContractorScopeInput,
} from './contractor-delivery-scope.support.js'

/** Teto de cidades lidas por recorte; acima disso o motor só não reconhece as mais raras. */
const SCOPE_CITY_LIMIT = 5000

const CITY_NAME = sql<string>`btrim(coalesce(${nfeAddresses.city}, ''))`
const CITY_STATE = assistantStateSql(nfeAddresses.state)

/** A grafia mais frequente primeiro: é a que o cache guarda quando duas grafias normalizam igual. */
export async function listContractorScopeCities(
  database: Database,
  input: Pick<ContractorScopeInput, 'companyId' | 'scope'>,
): Promise<readonly AssistantCity[]> {
  const rows = await withRecipient(
    withContractorScope(
      database.select({ name: CITY_NAME, state: CITY_STATE }).from(nfeDocuments).$dynamic(),
      database,
      { companyId: input.companyId, period: undefined, scope: input.scope },
    ),
  )
    .groupBy(CITY_NAME, CITY_STATE)
    .having(sql`${CITY_NAME} <> ''`)
    .orderBy(sql`count(*) desc`, CITY_NAME, CITY_STATE)
    .limit(SCOPE_CITY_LIMIT)

  return rows
}
