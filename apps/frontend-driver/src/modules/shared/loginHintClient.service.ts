/* Cópia por valor de apps/frontend-client/src/modules/shared/loginHintClient.service.ts (ADR-0075 §7). */
/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getDriverEnvironment } from './environment.config'
import { solveLoginChallenge } from './loginChallenge.service'

/**
 * Cópia por valor de `loginHintClient.service.ts` do portal. A etapa é anônima e **não tem
 * token**: ela acontece antes de existir sessão. A resposta é a mesma para quem existe e para quem
 * não existe — o servidor devolve o próprio valor digitado quando não resolve —, então não há nada
 * aqui a interpretar como "não encontrado".
 */
export async function resolveLoginHint(identifier: string): Promise<string> {
  const { apiBaseUrl } = getDriverEnvironment()
  /** Spec 348 D27: sem a prova de trabalho o servidor devolve o texto digitado, sem resolver. */
  const proof = await solveLoginChallenge(apiBaseUrl)
  const response = await fetch(`${apiBaseUrl}/login-hints`, {
    body: JSON.stringify(proof === undefined ? { identifier } : { identifier, proof }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
  if (!response.ok) return identifier

  const payload: unknown = await response.json()
  return readLoginHint(payload) ?? identifier
}

function readLoginHint(payload: unknown): string | undefined {
  if (typeof payload !== 'object' || payload === null || !('data' in payload)) return undefined
  const data: unknown = payload.data
  if (typeof data !== 'object' || data === null || !('loginHint' in data)) return undefined
  return typeof data.loginHint === 'string' && data.loginHint !== '' ? data.loginHint : undefined
}
