/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import {
  ERROR_TRACKING_CONNECT_ORIGIN,
  buildContentSecurityPolicy,
} from '../../src/modules/shared/contentSecurityPolicy.service'
import {
  initErrorTracking,
  readErrorTrackingConfig,
  scrubBreadcrumb,
  scrubErrorEvent,
} from '../../src/modules/shared/errorTracking.service'

const APP_DIRECTORY = fileURLToPath(new URL('../..', import.meta.url))
const DSN = 'https://public@o1.ingest.us.sentry.io/42'

async function readAppFile(path: string): Promise<string> {
  return readFile(`${APP_DIRECTORY}${path}`, 'utf8')
}

describe('rastreio de erro do navegador — configuração em tempo de execução', () => {
  test('sem DSN, ou com valor inválido, não liga e não lança', async () => {
    for (const source of [undefined, null, {}, { sentryDsn: '' }, { sentryDsn: 'nao-e-url' }])
      expect(readErrorTrackingConfig(source)).toBeUndefined()
    expect(readErrorTrackingConfig({ sentryDsn: 'http://public@host/1' })).toBeUndefined()
    expect(await initErrorTracking({})).toBe(false)
  })

  test('com DSN lê o ambiente que o servidor entregou', () => {
    expect(readErrorTrackingConfig({ sentryDsn: DSN, sentryEnvironment: 'staging' })).toEqual({
      dsn: DSN,
      environment: 'staging',
    })
    expect(readErrorTrackingConfig({ sentryDsn: DSN })?.environment).toBe('unknown')
  })

  test('o DSN nunca é compilado: nenhuma variável VITE_ de Sentry', async () => {
    const dockerfile = await readAppFile('Dockerfile')
    const service = await readAppFile('src/modules/shared/errorTracking.service.ts')

    expect(dockerfile).not.toMatch(/SENTRY/u)
    expect(service).not.toMatch(/import\.meta\.env/u)
  })

  test('o servidor entrega /runtime-config.js e o index.html o carrega antes do bundle', async () => {
    const server = await readAppFile('server.ts')
    const html = await readAppFile('index.html')

    expect(server).toContain("'/runtime-config.js'")
    expect(server).toContain('Bun.env.SENTRY_DSN')
    expect(server).toContain('Bun.env.SENTRY_ENVIRONMENT')
    expect(html.indexOf('/runtime-config.js')).toBeGreaterThan(-1)
    expect(html.indexOf('/runtime-config.js')).toBeLessThan(html.indexOf('/src/main.tsx'))
  })

  test('o service worker não congela o runtime-config.js no precache', async () => {
    expect(await readAppFile('vite.config.ts')).toContain("'**/runtime-config.js'")
  })

  test('a CSP deixa o navegador falar só com a ingestão do Sentry, sem o projeto', () => {
    const policy = buildContentSecurityPolicy({
      allowsInlineScript: false,
      apiBaseUrl: 'https://api.exemplo.test',
      keycloakUrl: 'https://auth.exemplo.test',
      mapTilesUrl: undefined,
    })
    const connectSource = policy.split('; ').find((entry) => entry.startsWith('connect-src '))

    for (const origin of ERROR_TRACKING_CONNECT_ORIGIN) expect(connectSource).toContain(origin)
    expect(connectSource).not.toContain('42')
  })
})

describe('rastreio de erro do navegador — nenhum dado pessoal sai (security.md §1)', () => {
  test('remove usuário e tudo do pedido, menos método e caminho', () => {
    const scrubbed = scrubErrorEvent({
      event_id: 'abc',
      request: {
        cookies: 'session=segredo',
        data: { nome: 'Maria' },
        headers: { Authorization: 'Bearer token-de-verdade' },
        method: 'POST',
        query_string: 'cpf=52998224725',
        url: 'https://app.exemplo/viagens?email=a@b.com#x',
      },
      user: { email: 'a@b.com', id: '1', ip_address: '203.0.113.7' },
    })

    expect(scrubbed['user']).toBeUndefined()
    expect(scrubbed['request']).toEqual({ method: 'POST', url: 'https://app.exemplo/viagens' })
    expect(scrubbed['event_id']).toBe('abc')
  })

  test('redige e-mail, telefone, CPF, CNPJ e chave de acesso no texto do erro', () => {
    const serialized = JSON.stringify(
      scrubErrorEvent({
        exception: {
          values: [
            {
              type: 'Error',
              value:
                'falhou para motorista@transportadora.com.br, (11) 98765-4321, 529.982.247-25, ' +
                '12.345.678/0001-95 e 35240612345678000195570010000012341000012347',
            },
          ],
        },
      }),
    )

    for (const leaked of [
      'motorista@transportadora.com.br',
      '98765-4321',
      '529.982.247-25',
      '0001-95',
      '35240612345678000195570010000012341000012347',
    ])
      expect(serialized).not.toContain(leaked)
    expect(serialized).toContain('Error')
  })

  test('descarta breadcrumb de console, clique e digitação e limpa a query das URLs', () => {
    for (const category of ['console', 'ui.click', 'ui.input'])
      expect(scrubBreadcrumb({ category, message: 'texto da tela' })).toBeNull()

    expect(
      scrubBreadcrumb({
        category: 'fetch',
        data: { method: 'GET', url: 'https://api.exemplo/v1/trips?cpf=1#x' },
      }),
    ).toEqual({
      category: 'fetch',
      data: { method: 'GET', url: 'https://api.exemplo/v1/trips' },
    })
  })
})
