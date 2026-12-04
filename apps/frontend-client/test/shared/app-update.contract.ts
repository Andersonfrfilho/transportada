/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import {
  APP_UPDATE_CHECK_INTERVAL_MILLISECONDS,
  scheduleUpdateChecks,
} from '@/modules/shared/appUpdate.service'
import {
  PORTAL_SESSION_STORAGE_KEY,
  readPortalSession,
  writePortalSession,
} from '@/modules/shared/portalSession.service'

/**
 * Regra do dono (03/12/2026, feature-review §1): aba aberta antes de um build novo recarrega sozinha. Defeito medido em
 * staging: o portal seguia no bundle antigo depois do deploy porque ninguém perguntava por service worker novo.
 */

const APPLICATION_ROOT = new URL('../..', import.meta.url)
const PANEL_ROOT = new URL('../../../frontend-transportada/', import.meta.url)

function readFrom(root: URL, filePath: string): Promise<string> {
  return Bun.file(new URL(filePath, root)).text()
}

function extractFunction(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`)
  const end = source.indexOf('\n}\n', start)
  if (start < 0 || end < 0) throw new Error(`FUNCTION_NOT_FOUND:${name}`)
  return source.slice(start, end + 3)
}

function createEnvironment(input: { isOnline: boolean; isVisible: boolean }) {
  let tick: () => void = () => undefined
  let handleVisibility: () => void = () => undefined
  let intervalMilliseconds = 0
  return {
    fire: () => tick(),
    changeVisibility: () => handleVisibility(),
    intervalMilliseconds: () => intervalMilliseconds,
    environment: {
      addVisibilityListener: (listener: () => void) => {
        handleVisibility = listener
      },
      isOnline: () => input.isOnline,
      isVisible: () => input.isVisible,
      setInterval: (handler: () => void, milliseconds: number) => {
        tick = handler
        intervalMilliseconds = milliseconds
      },
    },
  }
}

describe('configuração do service worker do portal', () => {
  test('autoUpdate assume a aba sem esperar e o registro é do módulo, não do script injetado', async () => {
    const config = await readFrom(APPLICATION_ROOT, 'vite.config.ts')

    expect(config).toContain("registerType: 'autoUpdate'")
    expect(config).not.toContain("registerType: 'prompt'")
    expect(config).toContain('injectRegister: false')
    expect(config).toContain('skipWaiting: true')
    expect(config).toContain('clientsClaim: true')
  })

  test('o index.html nunca fica preso: o servidor o revalida e só /assets/ é imutável', async () => {
    const server = await readFrom(APPLICATION_ROOT, 'server.ts')

    expect(server).toContain("const REVALIDATE_CACHE_CONTROL = 'no-cache'")
    expect(server).toContain("const IMMUTABLE_ASSET_PREFIX = '/assets/'")
  })

  test('a página registra o service worker, pergunta por versão nova e recarrega uma vez ao assumir', async () => {
    const main = await readFrom(APPLICATION_ROOT, 'src/main.tsx')

    expect(main).toContain("from 'virtual:pwa-register'")
    expect(main).toContain('registerSW({')
    expect(main).toContain('immediate: true')
    expect(main).toContain('scheduleUpdateChecks(registration')
    expect(main).not.toContain('onNeedReload')
    expect(main).not.toContain('onNeedRefresh')
  })

  test('com autoUpdate o módulo do plugin recarrega uma só vez no activated de versão nova', async () => {
    const register = await Bun.file(
      new URL('node_modules/vite-plugin-pwa/dist/client/build/register.js', APPLICATION_ROOT),
    ).text()
    const activatedBlock = register.slice(register.indexOf('"activated"'))

    expect(activatedBlock).toContain('event.isUpdate || event.isExternal')
    expect(activatedBlock).toContain('window.location.reload()')
    expect(register.match(/"activated"/gu)?.length).toBe(1)
  })
})

describe('checagem de versão nova do portal', () => {
  test('o intervalo é o do contador de atualização (60 s)', () => {
    expect(APP_UPDATE_CHECK_INTERVAL_MILLISECONDS).toBe(60_000)
  })

  test('pergunta no intervalo e ao voltar a aba, só com rede e aba visível', () => {
    let updates = 0
    const registration = {
      update: () => {
        updates += 1
        return Promise.resolve()
      },
    }
    const online = createEnvironment({ isOnline: true, isVisible: true })
    scheduleUpdateChecks(registration, online.environment)

    expect(online.intervalMilliseconds()).toBe(APP_UPDATE_CHECK_INTERVAL_MILLISECONDS)
    online.fire()
    online.changeVisibility()
    expect(updates).toBe(2)

    const offline = createEnvironment({ isOnline: false, isVisible: true })
    scheduleUpdateChecks(registration, offline.environment)
    offline.fire()
    expect(updates).toBe(2)

    const hidden = createEnvironment({ isOnline: true, isVisible: false })
    scheduleUpdateChecks(registration, hidden.environment)
    hidden.changeVisibility()
    expect(updates).toBe(2)
  })

  test('falha da pergunta nunca sobe', async () => {
    const online = createEnvironment({ isOnline: true, isVisible: true })
    scheduleUpdateChecks({ update: () => Promise.reject(new Error('NETWORK')) }, online.environment)

    online.fire()
    await Promise.resolve()
  })

  test('paridade: scheduleUpdateChecks é o mesmo do painel, só o intervalo muda', async () => {
    const portal = await readFrom(APPLICATION_ROOT, 'src/modules/shared/appUpdate.service.ts')
    const panel = await readFrom(PANEL_ROOT, 'src/modules/shared/appUpdate.service.ts')

    expect(extractFunction(portal, 'scheduleUpdateChecks')).toBe(
      extractFunction(panel, 'scheduleUpdateChecks'),
    )
  })
})

function createStorage(initial?: string) {
  const values = new Map<string, string>()
  if (initial !== undefined) values.set(PORTAL_SESSION_STORAGE_KEY, initial)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
}

describe('aba e período sobrevivem à recarga', () => {
  test('o que foi gravado volta igual', () => {
    const storage = createStorage()
    writePortalSession(storage, {
      period: { from: '2026-11-01', preset: 'custom', to: '2026-11-30' },
      tab: 'deliveries',
    })

    expect(readPortalSession(storage)).toEqual({
      period: { from: '2026-11-01', preset: 'custom', to: '2026-11-30' },
      tab: 'deliveries',
    })
  })

  test.each([
    ['vazio', undefined],
    ['JSON quebrado', '{'],
    ['aba desconhecida', JSON.stringify({ period: { from: '', preset: '30', to: '' }, tab: 'x' })],
    [
      'período inválido',
      JSON.stringify({ period: { from: '', preset: '999', to: '' }, tab: 'summary' }),
    ],
    ['formato errado', JSON.stringify([1])],
  ])('%s volta ao padrão (undefined)', (_name, stored) => {
    expect(readPortalSession(createStorage(stored))).toBeUndefined()
  })

  test('storage que falha ao gravar não derruba a tela', () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QUOTA')
      },
    }

    expect(() =>
      writePortalSession(storage, { period: { from: '', preset: '30', to: '' }, tab: 'summary' }),
    ).not.toThrow()
  })
})
