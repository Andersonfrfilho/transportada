/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.2: as cidades do recorte para o motor, guardadas 5 min por conta **e** recorte, já normalizadas. A
 * chave leva o recorte inteiro: a mesma conta com outro vínculo (admin, vínculo trocado) nunca lê a lista antiga.
 */
import type { AssistantCity } from '../../domain/assistant/assistant.types.js'
import { normalizeAssistantText } from '../../domain/assistant/assistant-text-normalizer.policy.js'
import type {
  ContractorAssistantCityPort,
  ContractorAssistantScopeParams,
} from './contractor-assistant.types.js'

const CITY_CACHE_TTL_MS = 5 * 60 * 1000
/** Teto de entradas: a mais antiga sai primeiro (o `Map` guarda a ordem de inserção). */
const CITY_CACHE_MAX_ENTRIES = 1000

type CityCacheEntry = { readonly cities: readonly AssistantCity[]; readonly expiresAt: number }

function cacheKey({ context, scope }: ContractorAssistantScopeParams): string {
  return JSON.stringify([
    context.companyId,
    context.userId,
    scope.taxIds.toSorted(),
    scope.contractorIds.toSorted(),
  ])
}

/** Uma entrada por cidade/UF: grafias que o motor normaliza igual ("São Paulo", "Sao  Paulo") não viram ambiguidade. */
function normalizeCities(rows: readonly AssistantCity[]): readonly AssistantCity[] {
  const byKey = new Map<string, AssistantCity>()
  for (const row of rows) {
    const tokens = normalizeAssistantText(row.name).tokens
    const state = row.state.trim().toUpperCase()
    const key = `${tokens.join(' ')}/${state}`
    if (tokens.length === 0 || byKey.has(key)) continue
    byKey.set(key, { name: row.name.trim(), state, tokens })
  }
  return [...byKey.values()]
}

export function createContractorAssistantCityCache(dependencies: {
  readonly clock?: () => Date
  /** As cidades distintas dos destinatários do recorte, a mais frequente primeiro. */
  readonly source: (params: ContractorAssistantScopeParams) => Promise<readonly AssistantCity[]>
}): ContractorAssistantCityPort {
  const entries = new Map<string, CityCacheEntry>()

  return {
    async listScopeCities(params) {
      const now = (dependencies.clock?.() ?? new Date()).getTime()
      const key = cacheKey(params)
      const cached = entries.get(key)
      if (cached !== undefined && cached.expiresAt > now) return cached.cities

      const cities = normalizeCities(await dependencies.source(params))
      entries.delete(key)
      if (entries.size >= CITY_CACHE_MAX_ENTRIES) {
        const oldest = entries.keys().next()
        if (oldest.done !== true) entries.delete(oldest.value)
      }
      entries.set(key, { cities, expiresAt: now + CITY_CACHE_TTL_MS })
      return cities
    },
  }
}
