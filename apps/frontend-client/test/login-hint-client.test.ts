/* Copyright (c) 2026 Ada Technology. MIT License. */
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'

import { resolveLoginHint } from '../src/modules/shared/loginHintClient.service'

const API_ENV_KEYS = [
  'VITE_API_URL',
  'VITE_CLIENT_APP_URL',
  'VITE_KEYCLOAK_CLIENT_ID',
  'VITE_KEYCLOAK_REALM',
  'VITE_KEYCLOAK_URL',
] as const

type FetchFunction = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

function requestBody(init: RequestInit | undefined): string {
  return typeof init?.body === 'string' ? init.body : ''
}

function stubFetch(response: Response): void {
  const stub: FetchFunction = () => Promise.resolve(response.clone())
  globalThis.fetch = mock(stub) as unknown as typeof fetch
}

describe('resolveLoginHint', () => {
  const previous: Record<(typeof API_ENV_KEYS)[number], string | undefined> = {
    VITE_API_URL: undefined,
    VITE_CLIENT_APP_URL: undefined,
    VITE_KEYCLOAK_CLIENT_ID: undefined,
    VITE_KEYCLOAK_REALM: undefined,
    VITE_KEYCLOAK_URL: undefined,
  }
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    for (const key of API_ENV_KEYS) previous[key] = process.env[key]
    process.env.VITE_API_URL = 'http://localhost:53001'
    process.env.VITE_CLIENT_APP_URL = 'http://localhost:53100'
    process.env.VITE_KEYCLOAK_CLIENT_ID = 'transportada-client'
    process.env.VITE_KEYCLOAK_REALM = 'transportada'
    process.env.VITE_KEYCLOAK_URL = 'http://localhost:58080'
  })

  afterEach(() => {
    for (const key of API_ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
    globalThis.fetch = originalFetch
  })

  test('returns the resolved login hint on a valid response', async () => {
    stubFetch(new Response(JSON.stringify({ data: { loginHint: 'anderson.filho' } })))

    expect(await resolveLoginHint('anderson@example.com')).toBe('anderson.filho')
  })

  test('falls back to the typed value when the response is not ok', async () => {
    stubFetch(new Response(null, { status: 500 }))

    expect(await resolveLoginHint('anderson@example.com')).toBe('anderson@example.com')
  })

  test('falls back to the typed value when the payload has no login hint', async () => {
    stubFetch(new Response(JSON.stringify({ data: {} })))

    expect(await resolveLoginHint('anderson@example.com')).toBe('anderson@example.com')
  })

  /**
   * Spec 348 D27: o desafio é resolvido no navegador e a solução vai junto com o identificador. O
   * hash é o mesmo que a API publica: `sha256(salt + number)` em hex.
   */
  test('solves the login challenge and sends the proof with the identifier', async () => {
    const { createHash } = await import('node:crypto')
    const salt = 'a1b2c3d4e5f60718293a4b5c?expires=1800000300'
    const challenge = createHash('sha256').update(`${salt}777`).digest('hex')
    const bodies: unknown[] = []
    const stub: FetchFunction = (input, init) => {
      const url = requestUrl(input)
      if (url.endsWith('/login-challenges')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: {
                algorithm: 'SHA-256',
                challenge,
                maxNumber: 2000,
                salt,
                signature: 'f'.repeat(64),
              },
            }),
            { status: 201 },
          ),
        )
      }
      bodies.push(JSON.parse(requestBody(init)))
      return Promise.resolve(
        new Response(JSON.stringify({ data: { loginHint: 'anderson.filho' } })),
      )
    }
    globalThis.fetch = mock(stub) as unknown as typeof fetch

    expect(await resolveLoginHint('529.982.247-25')).toBe('anderson.filho')
    expect(bodies).toEqual([
      { identifier: '529.982.247-25', proof: { number: 777, salt, signature: 'f'.repeat(64) } },
    ])
  })

  test('sends the identifier without proof when the challenge is unavailable', async () => {
    const bodies: unknown[] = []
    const stub: FetchFunction = (input, init) => {
      if (requestUrl(input).endsWith('/login-challenges')) {
        return Promise.resolve(new Response(null, { status: 429 }))
      }
      bodies.push(JSON.parse(requestBody(init)))
      return Promise.resolve(new Response(JSON.stringify({ data: { loginHint: 'typed@x.test' } })))
    }
    globalThis.fetch = mock(stub) as unknown as typeof fetch

    expect(await resolveLoginHint('typed@x.test')).toBe('typed@x.test')
    expect(bodies).toEqual([{ identifier: 'typed@x.test' }])
  })

  test('ignores a challenge larger than the accepted ceiling', async () => {
    const bodies: unknown[] = []
    const stub: FetchFunction = (input, init) => {
      if (requestUrl(input).endsWith('/login-challenges')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: { challenge: 'x', maxNumber: 50_000_000, salt: 's', signature: 'g' },
            }),
          ),
        )
      }
      bodies.push(JSON.parse(requestBody(init)))
      return Promise.resolve(new Response(JSON.stringify({ data: { loginHint: 'a' } })))
    }
    globalThis.fetch = mock(stub) as unknown as typeof fetch

    await resolveLoginHint('a@b.test')
    expect(bodies).toEqual([{ identifier: 'a@b.test' }])
  })
})

/**
 * O resolvedor do desafio é cópia por valor nas três apps com login por identificador (painel,
 * portal, motorista). Cópia que diverge é o captcha de uma app aceitando o que a outra recusa.
 */
describe('loginChallenge.service.ts is the same file in the three apps', () => {
  test('portal, painel e motorista têm o mesmo resolvedor', async () => {
    const fs = await import('node:fs/promises')
    const path = await import('node:path')
    const apps = path.resolve(import.meta.dir, '../..')
    const [client, panel, driver] = await Promise.all(
      [
        'frontend-client/src/modules/shared/loginChallenge.service.ts',
        'frontend-transportada/src/modules/identity/shared/loginChallenge.service.ts',
        'frontend-driver/src/modules/shared/loginChallenge.service.ts',
      ].map((file) => fs.readFile(path.resolve(apps, file), 'utf8')),
    )

    expect(panel).toBe(client)
    expect(driver).toBe(client)
  })
})
