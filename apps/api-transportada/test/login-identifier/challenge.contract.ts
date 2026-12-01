/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { createHash } from 'node:crypto'

import { describe, expect, test } from 'bun:test'

import type { RateLimitOutcome } from '../../src/http/rate-limiter.service.js'
import type { RateLimitWindowStorePort } from '../../src/http/rate-limit-window.port.js'
import {
  createLoginChallengeService,
  LOGIN_CHALLENGE_SPENT_SCOPE,
} from '../../src/identity/application/login-challenge.service.js'
import {
  deriveLoginChallengeKey,
  issueLoginChallenge,
  LOGIN_CHALLENGE_MAX_NUMBER,
  LOGIN_CHALLENGE_TTL_SECONDS,
  verifyLoginChallengeProof,
  type LoginChallenge,
  type LoginChallengeProof,
} from '../../src/identity/domain/login-challenge.policy.js'
import { createLoginHintRoutes } from '../../src/identity/presentation/login-hint.routes.js'

/**
 * Spec 348 D27 / CA11: o captcha do login é prova de trabalho nossa. Sem prova válida, nada é
 * resolvido; a prova vale uma vez só; e o teto por identificador conta depois da prova.
 */

const KEY = deriveLoginChallengeKey(new Uint8Array(32).fill(7))
const NOW = 1_800_000_000
const RANDOM_HEX = 'a1b2c3d4e5f60718293a4b5c'

/** O que o navegador faz: acha o número cujo hash é o publicado. */
function solve(challenge: LoginChallenge): LoginChallengeProof {
  for (let number = 0; number <= challenge.maxNumber; number += 1) {
    const hash = createHash('sha256').update(`${challenge.salt}${number}`).digest('hex')
    if (hash === challenge.challenge) {
      return { number, salt: challenge.salt, signature: challenge.signature }
    }
  }
  throw new Error('desafio sem solução')
}

function issue(secretNumber = 4_321, nowSeconds = NOW): LoginChallenge {
  return issueLoginChallenge({ key: KEY, nowSeconds, randomHex: RANDOM_HEX, secretNumber })
}

function createMemoryWindows(): RateLimitWindowStorePort & { readonly calls: string[] } {
  const hits = new Map<string, number>()
  const calls: string[] = []
  return {
    calls,
    async consume({ maxRequests, scope, subjectKey }): Promise<RateLimitOutcome> {
      calls.push(`${scope}:${subjectKey}`)
      const key = `${scope}:${subjectKey}`
      const count = (hits.get(key) ?? 0) + 1
      hits.set(key, count)
      return count <= maxRequests ? { allowed: true } : { allowed: false, retryAfterSeconds: 60 }
    },
  }
}

describe('o desafio (política pura)', () => {
  test('o formato é o do Altcha, com prazo dentro do salt', () => {
    const challenge = issue()

    expect(challenge.algorithm).toBe('SHA-256')
    expect(challenge.maxNumber).toBe(LOGIN_CHALLENGE_MAX_NUMBER)
    expect(challenge.salt).toBe(`${RANDOM_HEX}?expires=${NOW + LOGIN_CHALLENGE_TTL_SECONDS}`)
    expect(challenge.challenge).toMatch(/^[0-9a-f]{64}$/)
    expect(challenge.signature).toMatch(/^[0-9a-f]{64}$/)
    /** O número sorteado nunca sai na resposta. */
    expect(JSON.stringify(challenge)).not.toContain('4321')
  })

  test('a solução achada por força bruta vale', () => {
    const proof = solve(issue())

    expect(proof.number).toBe(4_321)
    expect(verifyLoginChallengeProof({ key: KEY, nowSeconds: NOW + 10, proof })).toBe('valid')
  })

  test.each([
    ['número errado', (proof: LoginChallengeProof) => ({ ...proof, number: proof.number + 1 })],
    [
      'assinatura trocada',
      (proof: LoginChallengeProof) => ({ ...proof, signature: 'f'.repeat(64) }),
    ],
    [
      'prazo esticado no salt',
      (proof: LoginChallengeProof) => ({
        ...proof,
        salt: proof.salt.replace(/expires=\d+/, `expires=${NOW + 3_600}`),
      }),
    ],
    ['salt fora do formato', (proof: LoginChallengeProof) => ({ ...proof, salt: 'abc' })],
    ['número negativo', (proof: LoginChallengeProof) => ({ ...proof, number: -1 })],
    ['número fracionário', (proof: LoginChallengeProof) => ({ ...proof, number: 1.5 })],
    [
      'número acima do teto',
      (proof: LoginChallengeProof) => ({ ...proof, number: LOGIN_CHALLENGE_MAX_NUMBER + 1 }),
    ],
    ['assinatura curta', (proof: LoginChallengeProof) => ({ ...proof, signature: 'ab' })],
  ])('%s é inválido', (_name, tamper) => {
    const proof = tamper(solve(issue()))

    expect(verifyLoginChallengeProof({ key: KEY, nowSeconds: NOW + 10, proof })).toBe('invalid')
  })

  test('outra chave não reconhece o desafio', () => {
    const proof = solve(issue())
    const otherKey = deriveLoginChallengeKey(new Uint8Array(32).fill(8))

    expect(verifyLoginChallengeProof({ key: otherKey, nowSeconds: NOW, proof })).toBe('invalid')
  })

  test('passado o prazo, vence', () => {
    const proof = solve(issue())

    expect(
      verifyLoginChallengeProof({
        key: KEY,
        nowSeconds: NOW + LOGIN_CHALLENGE_TTL_SECONDS,
        proof,
      }),
    ).toBe('expired')
  })

  test('a chave do desafio não é a chave do limitador', () => {
    const base = new Uint8Array(32).fill(7)

    expect(Buffer.from(KEY).equals(Buffer.from(base))).toBe(false)
  })
})

describe('o resgate (uso único)', () => {
  function service(windows = createMemoryWindows()) {
    return {
      service: createLoginChallengeService({
        key: KEY,
        now: () => (NOW + 5) * 1000,
        spentSubjectKey: (salt) => `opaque:${salt.length}:${salt.slice(0, 4)}`,
        spentWindows: windows,
      }),
      windows,
    }
  }

  test('vale uma vez; a segunda é recusada', async () => {
    const { service: challenges, windows } = service()
    const proof = solve(issue())

    expect(await challenges.redeem(proof)).toBe('accepted')
    expect(await challenges.redeem(proof)).toBe('rejected')
    /** Só a chave opaca chega ao balde, nunca o salt em claro. */
    expect(windows.calls.every((call) => call.startsWith(`${LOGIN_CHALLENGE_SPENT_SCOPE}:`))).toBe(
      true,
    )
    expect(windows.calls.join()).not.toContain(RANDOM_HEX)
  })

  test('prova inválida não toca o banco', async () => {
    const { service: challenges, windows } = service()
    const proof = { ...solve(issue()), number: 0 }

    expect(await challenges.redeem(proof)).toBe('rejected')
    expect(windows.calls).toEqual([])
  })

  test('o desafio emitido pelo serviço é resolvível e resgatável', async () => {
    const { service: challenges } = service()
    const challenge = challenges.issue()

    expect(challenge.salt).toMatch(/^[0-9a-f]{24}\?expires=\d{10}$/)
    expect(await challenges.redeem(solve(challenge))).toBe('accepted')
  })
})

describe('as rotas do login (CA11)', () => {
  function setup(options: { readonly identifierLimitAllowed?: boolean } = {}) {
    const events: string[] = []
    const windows = createMemoryWindows()
    const loginChallenge = createLoginChallengeService({
      key: KEY,
      now: () => (NOW + 5) * 1000,
      spentSubjectKey: (salt) => `opaque:${salt}`,
      spentWindows: windows,
    })
    const [challengeRoute, hintRoute] = createLoginHintRoutes({
      challengeRateLimit: { maxRequests: 60, windowSeconds: 600 },
      async consumeIdentifierLimit(target) {
        events.push(`limit:${target}`)
        return options.identifierLimitAllowed === false
          ? { allowed: false, retryAfterSeconds: 42 }
          : { allowed: true }
      },
      loginChallenge: {
        issue: () => issue(),
        async redeem(proof) {
          const result = await loginChallenge.redeem(proof)
          events.push(`redeem:${result}`)
          return result
        },
      },
      rateLimit: { maxRequests: 60, windowSeconds: 600 },
      resolveLoginHint: {
        async execute({ typed }) {
          events.push(`resolve:${typed}`)
          return { loginHint: 'ana.fiscal', matched: true }
        },
      },
    })

    async function post(path: string, body: unknown, route = hintRoute): Promise<Response> {
      return route!.execute({
        correlationId: 'login-challenge',
        limitTarget: async () => ({ allowed: true }),
        pathParameters: {},
        request: new Request(`http://localhost${path}`, {
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        }),
      })
    }

    return { challengeRoute, events, post }
  }

  async function status(promise: Promise<Response>): Promise<number> {
    try {
      return (await promise).status
    } catch (error) {
      return (error as { status: number }).status
    }
  }

  test('POST /login-challenges entrega o desafio sem cache', async () => {
    const { challengeRoute, post } = setup()

    const response = await post('/login-challenges', {}, challengeRoute)
    const payload = (await response.json()) as { data: LoginChallenge }

    expect(response.status).toBe(201)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(payload.data.salt).toContain('?expires=')
  })

  test('sem prova, nada é resolvido: volta o texto digitado, como para quem não existe', async () => {
    const { events, post } = setup()

    const response = await post('/login-hints', { identifier: ' 529.982.247-25 ' })

    expect(await response.json()).toEqual({ data: { loginHint: '529.982.247-25' } })
    expect(events).toEqual([])
  })

  test('prova inválida é 403, sem contar o identificador nem resolver', async () => {
    const { events, post } = setup()
    const proof = { ...solve(issue()), number: 0 }

    expect(await status(post('/login-hints', { identifier: '52998224725', proof }))).toBe(403)
    expect(events).toEqual(['redeem:rejected'])
  })

  test('prova válida: resgata, conta o identificador normalizado e só então resolve', async () => {
    const { events, post } = setup()

    const response = await post('/login-hints', {
      identifier: '529.982.247-25',
      proof: solve(issue()),
    })

    expect(await response.json()).toEqual({ data: { loginHint: 'ana.fiscal' } })
    expect(events).toEqual(['redeem:accepted', 'limit:52998224725', 'resolve:529.982.247-25'])
  })

  test('a mesma prova não vale duas vezes', async () => {
    const { post } = setup()
    const proof = solve(issue())

    expect(await status(post('/login-hints', { identifier: 'ana@empresa.test', proof }))).toBe(200)
    expect(await status(post('/login-hints', { identifier: 'ana@empresa.test', proof }))).toBe(403)
  })

  test('teto do identificador estourado é 429 e não resolve', async () => {
    const { events, post } = setup({ identifierLimitAllowed: false })

    expect(
      await status(post('/login-hints', { identifier: '52998224725', proof: solve(issue()) })),
    ).toBe(429)
    expect(events).toEqual(['redeem:accepted', 'limit:52998224725'])
  })

  test.each([
    [{ identifier: 'a', proof: 'x' }],
    [{ identifier: 'a', proof: { number: '1', salt: 's', signature: 'g' } }],
    [{ identifier: 'a', proof: { number: 1, salt: 's'.repeat(200), signature: 'g' } }],
    [{ identifier: 'a', proof: null }],
  ])('prova malformada é 400: %p', async (body) => {
    const { events, post } = setup()

    expect(await status(post('/login-hints', body))).toBe(400)
    expect(events).toEqual([])
  })
})
