/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Spec 348 D27: o captcha do passo do identificador é uma **prova de trabalho nossa**, no formato do
 * Altcha — sem terceiro, sem origem nova na CSP e sem dado de quem tenta entrar saindo da nossa
 * infraestrutura. O servidor sorteia um número, publica só o hash dele junto com o `salt` e assina
 * o hash. O navegador acha o número por força bruta e devolve `salt`, `number` e a assinatura.
 *
 * Nada fica guardado na emissão: a assinatura prova que o desafio é nosso e o `expires` dentro do
 * `salt` prova que ele é recente. O que impede reusar a mesma solução é o resgate (`redeem`), que
 * marca o `salt` como gasto.
 */

/** Versão no domínio: trocar o formato vira `v2` sem que uma assinatura antiga valha no novo. */
const CHALLENGE_KEY_DOMAIN = 'transportada:login-challenge:v1'

export const LOGIN_CHALLENGE_ALGORITHM = 'SHA-256'

/**
 * Teto do número sorteado. A média é metade disso em SHA-256 no aparelho: ~10 mil hashes, que um
 * celular simples faz em fração de segundo e que um script que quer varrer milhares de CNPJs paga a
 * cada tentativa, somado ao teto por IP.
 */
export const LOGIN_CHALLENGE_MAX_NUMBER = 20_000

/** Tempo para resolver e enviar. Passado isso, a solução não vale e o navegador pede outro. */
export const LOGIN_CHALLENGE_TTL_SECONDS = 300

/** `<24 hex aleatórios>?expires=<epoch em segundos>` — o mesmo desenho do `salt` do Altcha. */
const SALT_PATTERN = /^[0-9a-f]{24}\?expires=(\d{10})$/
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/

export type LoginChallenge = {
  readonly algorithm: typeof LOGIN_CHALLENGE_ALGORITHM
  /** `sha256(salt + number)` em hex: o que o navegador tem de reproduzir. */
  readonly challenge: string
  readonly maxNumber: number
  readonly salt: string
  /** `hmac(chave, challenge)` em hex: prova que o desafio saiu daqui. */
  readonly signature: string
}

export type LoginChallengeProof = {
  readonly number: number
  readonly salt: string
  readonly signature: string
}

export type LoginChallengeVerdict = 'expired' | 'invalid' | 'valid'

/**
 * A chave do desafio é derivada da chave do limitador (`RATE_LIMIT_SUBJECT_HMAC_KEY`), com domínio
 * próprio: as duas nunca produzem o mesmo MAC para a mesma mensagem, e o captcha não pede segredo
 * novo em staging e produção.
 */
export function deriveLoginChallengeKey(rateLimitSubjectHmacKey: Uint8Array): Buffer {
  return createHmac('sha256', rateLimitSubjectHmacKey).update(CHALLENGE_KEY_DOMAIN).digest()
}

export function issueLoginChallenge(input: {
  readonly key: Uint8Array
  readonly nowSeconds: number
  /** 12 bytes aleatórios, em hex. */
  readonly randomHex: string
  /** Inteiro sorteado em `[0, maxNumber]`. */
  readonly secretNumber: number
}): LoginChallenge {
  const expires = Math.floor(input.nowSeconds) + LOGIN_CHALLENGE_TTL_SECONDS
  const salt = `${input.randomHex}?expires=${expires}`
  const challenge = hashChallenge(salt, input.secretNumber)

  return {
    algorithm: LOGIN_CHALLENGE_ALGORITHM,
    challenge,
    maxNumber: LOGIN_CHALLENGE_MAX_NUMBER,
    salt,
    signature: signChallenge(input.key, challenge),
  }
}

/**
 * Falha fechada: qualquer coisa fora do formato é `invalid`, nunca "não deu para checar, passa".
 * Um `expires` além do prazo que o servidor daria também é `invalid` — sem a chave ninguém o forja,
 * mas a guarda custa uma comparação.
 */
export function verifyLoginChallengeProof(input: {
  readonly key: Uint8Array
  readonly nowSeconds: number
  readonly proof: LoginChallengeProof
}): LoginChallengeVerdict {
  const { number, salt, signature } = input.proof
  const match = SALT_PATTERN.exec(salt)
  if (match === null || !SIGNATURE_PATTERN.test(signature)) return 'invalid'
  if (!Number.isInteger(number) || number < 0 || number > LOGIN_CHALLENGE_MAX_NUMBER) {
    return 'invalid'
  }

  const expected = Buffer.from(signChallenge(input.key, hashChallenge(salt, number)), 'hex')
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return 'invalid'

  const expires = Number(match[1])
  if (expires > input.nowSeconds + LOGIN_CHALLENGE_TTL_SECONDS) return 'invalid'
  if (expires <= input.nowSeconds) return 'expired'
  return 'valid'
}

function hashChallenge(salt: string, number: number): string {
  return createHash('sha256').update(`${salt}${number}`).digest('hex')
}

function signChallenge(key: Uint8Array, challenge: string): string {
  return createHmac('sha256', key).update(challenge).digest('hex')
}
