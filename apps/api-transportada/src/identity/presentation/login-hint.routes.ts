/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { RateLimitCeiling, RateLimitOutcome } from '../../http/rate-limiter.service.js'
import { defineAnonymousRoute } from '../../http/router.service.js'
import {
  API_LOGIN_CHALLENGES_PATH,
  API_LOGIN_HINTS_PATH,
  HTTP_ERROR,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import { ApiError } from '../../shared/api.error.js'
import type { LoginChallengeService } from '../application/login-challenge.service.js'
import type { ResolveLoginHintUseCase } from '../application/resolve-login-hint.use-case.js'
import type { LoginChallengeProof } from '../domain/login-challenge.policy.js'
import { normalizeRateLimitTarget } from '../domain/login-identifier.policy.js'

/** O campo de login não é um endereço nem um documento: é o que a pessoa lembra. */
const MAX_IDENTIFIER_LENGTH = 254

/** Tamanho máximo de cada campo da prova: o `salt` tem 43 caracteres e a assinatura 64. */
const MAX_PROOF_FIELD_LENGTH = 128

type LoginHintInput = {
  readonly identifier: string
  readonly proof: LoginChallengeProof | undefined
}

type Dependencies = {
  readonly challengeRateLimit: RateLimitCeiling
  /**
   * Spec 348 D27: o teto por identificador conta **só** o pedido com prova válida. Contado antes da
   * prova (como o `target` do roteador faz), qualquer um trancaria a resolução do CPF de outra
   * pessoa sem pagar trabalho nenhum.
   */
  readonly consumeIdentifierLimit: (target: string) => Promise<RateLimitOutcome>
  readonly loginChallenge: LoginChallengeService
  readonly rateLimit: RateLimitCeiling
  readonly resolveLoginHint: ResolveLoginHintUseCase
}

/**
 * A primeira etapa do login, e a **única** coisa que ela faz é dizer ao provedor qual login é aquele.
 * A senha nunca passa por aqui: ela continua indo direto ao Keycloak, no fluxo de browser, com PKCE.
 *
 * A rota é anônima porque acontece antes de existir sessão — e é justamente por isso que ela
 * **responde igual para quem existe e para quem não existe**. Dizer "não encontrado" entregaria a
 * base de e-mails, CPFs e telefones a quem tivesse um script; o produto já tomou essa decisão em
 * `POST /password-resets`, que responde 204 sempre pelo mesmo motivo.
 *
 * Spec 348 D27 (emenda à ADR-0076 §3): nada é resolvido sem a prova de trabalho do
 * `POST /login-challenges`. Sem prova, a resposta é o próprio texto digitado — a mesma de quem não
 * existe —, e o e-mail continua entrando, porque o Keycloak o procura sozinho. Prova inválida,
 * vencida ou já usada é 403. Depois da prova, o teto por identificador; só então a busca.
 */
export function createLoginHintRoutes(dependencies: Dependencies) {
  return [
    defineAnonymousRoute<null>({
      async handle(): Promise<Response> {
        return new Response(JSON.stringify({ data: dependencies.loginChallenge.issue() }), {
          headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
          status: 201,
        })
      },
      method: 'POST',
      async parse(): Promise<null> {
        return null
      },
      pathname: API_LOGIN_CHALLENGES_PATH,
      rateLimit: {
        ...dependencies.challengeRateLimit,
        scope: 'login-challenges-ip',
        store: 'postgres',
      },
    }),
    defineAnonymousRoute<LoginHintInput>({
      async handle({ input }): Promise<Response> {
        if (input.proof === undefined) return loginHintResponse(input.identifier.trim())

        if ((await dependencies.loginChallenge.redeem(input.proof)) === 'rejected') {
          throw new ApiError(HTTP_ERROR.forbidden)
        }
        const outcome = await dependencies.consumeIdentifierLimit(
          normalizeRateLimitTarget(input.identifier),
        )
        if (!outcome.allowed) {
          throw new ApiError({
            ...HTTP_ERROR.tooManyRequests,
            headers: { 'retry-after': String(outcome.retryAfterSeconds) },
          })
        }

        const { loginHint } = await dependencies.resolveLoginHint.execute({
          typed: input.identifier,
        })

        return loginHintResponse(loginHint)
      },
      method: 'POST',
      async parse({ request }): Promise<LoginHintInput> {
        const body: unknown = await request.json().catch(() => {
          throw new ApiError(HTTP_ERROR.invalidRequest)
        })
        if (
          typeof body !== 'object' ||
          body === null ||
          !('identifier' in body) ||
          typeof body.identifier !== 'string' ||
          body.identifier.trim() === '' ||
          body.identifier.length > MAX_IDENTIFIER_LENGTH
        ) {
          throw new ApiError(HTTP_ERROR.invalidRequest)
        }

        return {
          identifier: body.identifier,
          proof: 'proof' in body ? parseProof(body.proof) : undefined,
        }
      },
      pathname: API_LOGIN_HINTS_PATH,
      rateLimit: { ...dependencies.rateLimit, scope: 'login-hints-ip', store: 'postgres' },
    }),
  ]
}

/** Só o palpite. `matched` fica no servidor — publicá-lo seria dizer quem existe. */
function loginHintResponse(loginHint: string): Response {
  return new Response(JSON.stringify({ data: { loginHint } }), {
    headers: { 'content-type': JSON_CONTENT_TYPE },
    status: 200,
  })
}

/** Forma errada é 400; forma certa com conteúdo errado é a verificação quem recusa (403). */
function parseProof(value: unknown): LoginChallengeProof {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('number' in value) ||
    !('salt' in value) ||
    !('signature' in value) ||
    typeof value.number !== 'number' ||
    typeof value.salt !== 'string' ||
    typeof value.signature !== 'string' ||
    value.salt.length > MAX_PROOF_FIELD_LENGTH ||
    value.signature.length > MAX_PROOF_FIELD_LENGTH
  ) {
    throw new ApiError(HTTP_ERROR.invalidRequest)
  }
  return { number: value.number, salt: value.salt, signature: value.signature }
}
