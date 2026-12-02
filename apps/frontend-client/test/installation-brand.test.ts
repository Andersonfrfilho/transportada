/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import { readInstallationBrand } from '../src/modules/shared/installationBrand.service'
import {
  mergeInstallationBrand,
  readCachedInstallationBrand,
  writeCachedInstallationBrand,
} from '../src/modules/shared/installationBrandCache.service'

const APPS = new URL('../../', import.meta.url)
const API_URL = 'https://api.exemplo.test'

function read(path: string): Promise<string> {
  return Bun.file(new URL(path, APPS)).text()
}

function clientOf(body: unknown) {
  return {
    apiUrl: API_URL,
    fetch: (() => Promise.resolve(Response.json(body))) as unknown as typeof globalThis.fetch,
  }
}

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  }
}

describe('a marca da instalação na entrada do portal (cópia por valor do painel)', () => {
  test('os serviços de marca são idênticos aos do painel', async () => {
    for (const file of ['installationBrand.service.ts', 'installationBrandCache.service.ts']) {
      const panel = await read(`frontend-transportada/src/modules/identity/shared/${file}`)
      const portal = await read(`frontend-client/src/modules/shared/${file}`)
      expect(portal).toBe(panel)
    }
  })

  test('lê o nome da empresa e aponta o logotipo para a API', async () => {
    const brand = await readInstallationBrand(
      clientOf({ data: { brandName: null, units: [{ displayName: 'Empresa Exemplo' }] } }),
    )

    expect(brand).toEqual({ logoUrl: `${API_URL}/public/landing-logo`, name: 'Empresa Exemplo' })
  })

  test('API fora do ar cai no produto (nome nulo), sem lançar', async () => {
    const brand = await readInstallationBrand({
      apiUrl: API_URL,
      fetch: (() => Promise.reject(new Error('rede'))) as unknown as typeof globalThis.fetch,
    })

    expect(brand.name).toBeNull()
  })

  test('a marca guardada volta igual e leitura sem nome não a apaga', () => {
    const storage = memoryStorage()
    const company = { logoUrl: `${API_URL}/public/landing-logo`, name: 'Empresa Exemplo' }

    writeCachedInstallationBrand(company, storage)

    expect(readCachedInstallationBrand(storage)).toEqual(company)
    expect(
      mergeInstallationBrand({ cached: company, fetched: { ...company, name: null } }),
    ).toEqual(company)
  })

  test('a tela de entrar lê a marca e deixa o produto só como fallback', async () => {
    const login = await read('frontend-client/src/modules/shared/LoginIdentifier.page.tsx')

    expect(login).toContain('readInstallationBrand')
    expect(login).toContain('resolveThemedLogoUrl')
    expect(login).toContain('useState<InstallationBrand | undefined>(readCachedInstallationBrand)')
    expect(login).toContain("brand.name ?? 'TransportAdA'")
    expect(login).not.toContain('<strong className={styles.brandName}>TransportAdA</strong>')
  })
})
