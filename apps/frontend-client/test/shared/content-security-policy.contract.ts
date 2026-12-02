/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

import {
  EXTERNAL_CONNECT_ORIGIN,
  NON_FETCH_ORIGIN,
  THIRD_PARTY_MAP_HOSTS,
  buildContentSecurityPolicy,
} from '../../src/modules/shared/contentSecurityPolicy.service'

const ORIGINS = {
  apiBaseUrl: 'https://api.exemplo.test',
  keycloakUrl: 'https://auth.exemplo.test',
}

describe('a CSP do portal do contratante (spec 063 T009)', () => {
  /**
   * ADR-0050 §1: a separação é de segurança, e ela aparece aqui — o portal **não tem destino externo
   * nenhum**. Toda origem que entrasse seria um terceiro sabendo que uma carga daquele cliente está
   * em trânsito.
   */
  test('não declara destino externo (o Sentry é à parte, só com erro já limpo)', () => {
    expect(EXTERNAL_CONNECT_ORIGIN).toEqual([])

    const policy = buildContentSecurityPolicy({ ...ORIGINS, allowsInlineScript: false })
    const connectSource = policy
      .split('; ')
      .find((directive) => directive.startsWith('connect-src '))

    expect(connectSource).toBe(
      "connect-src 'self' https://*.ingest.us.sentry.io https://api.exemplo.test https://auth.exemplo.test",
    )
  })

  /** Sem `iframe` e sem imagem de terceiro: o mapa é desenho nosso, e nada de fora renderiza aqui. */
  test('fecha frame e imagem de terceiro', () => {
    const policy = buildContentSecurityPolicy({ ...ORIGINS, allowsInlineScript: false })

    expect(policy).toContain("frame-src 'none'")
    expect(policy).toContain("frame-ancestors 'none'")
    expect(policy).toContain("img-src 'self'")
    expect(policy).toContain("object-src 'none'")
  })

  /**
   * Spec 164 T9: a foto da ocorrência sai por URL assinada do armazenamento, que não é a origem do
   * portal. Sem esta origem, o navegador bloqueia a imagem e a tela mostra foto quebrada **sem
   * nenhum erro de rede** — o pior modo de falha possível para quem está do outro lado.
   */
  test('a origem do armazenamento entra em img-src, e só ela', () => {
    const policy = buildContentSecurityPolicy({
      ...ORIGINS,
      allowsInlineScript: false,
      storageBaseUrl: 'https://objetos.exemplo.test/bucket/qualquer',
    })

    expect(policy).toContain("img-src 'self' https://api.exemplo.test https://objetos.exemplo.test")
    expect(policy).not.toContain('img-src data:')
    expect(policy).not.toContain('img-src blob:')
  })

  /**
   * Spec 183 T702b (decisão do usuário em 25/09/2026, emenda à ADR-0073): a contratante anexa pelo
   * seletor de arquivo, e o arquivo sobe **direto** ao armazenamento pela URL assinada de PUT que a
   * API emite. O armazenamento não é terceiro — é o bucket da própria instalação, a mesma origem que
   * já servia a foto —, e a URL só aceita aquele objeto e aquele tamanho por 15 minutos. O áudio do
   * anexo toca por `<audio>` (`media-src`). Terceiro continua sem entrar: a lista externa segue vazia.
   */
  test('o armazenamento entra em connect-src e media-src, e só ele', () => {
    const policy = buildContentSecurityPolicy({
      ...ORIGINS,
      allowsInlineScript: false,
      storageBaseUrl: 'https://objetos.exemplo.test/bucket/qualquer',
    })
    const directive = (name: string) =>
      policy.split('; ').find((entry) => entry.startsWith(`${name} `))

    expect(directive('connect-src')).toBe(
      "connect-src 'self' https://*.ingest.us.sentry.io https://api.exemplo.test https://auth.exemplo.test https://objetos.exemplo.test",
    )
    expect(directive('media-src')).toBe("media-src 'self' https://objetos.exemplo.test")
    expect(EXTERNAL_CONNECT_ORIGIN).toEqual([])
  })

  test('sem armazenamento declarado, nada entra', () => {
    const policy = buildContentSecurityPolicy({ ...ORIGINS, allowsInlineScript: false })

    expect(policy).toContain("media-src 'self';")
  })

  /**
   * Spec 348 T1 (ADR-0050 §5, atualizada em 01/12/2026): o mapa de ruas do portal é o PMTiles do
   * próprio produto (serviço `map-tiles`), lido por faixa de bytes. A origem dele entra **só** em
   * `connect-src` — nunca em `img-src`, `frame-src`, `worker-src` ou `media-src` —, e o caminho do
   * arquivo é cortado: a diretiva leva origem, não URL.
   */
  test('a origem do mapa próprio entra em connect-src, e só lá', () => {
    const policy = buildContentSecurityPolicy({
      ...ORIGINS,
      allowsInlineScript: false,
      mapTilesUrl: 'https://mapa.exemplo.test/map-tiles/area.pmtiles',
    })

    expect(directiveOf(policy, 'connect-src')).toBe(
      "connect-src 'self' https://*.ingest.us.sentry.io https://api.exemplo.test https://auth.exemplo.test https://mapa.exemplo.test",
    )
    const others = policy.split('; ').filter((directive) => !directive.startsWith('connect-src '))
    expect(others.filter((directive) => directive.includes('mapa.exemplo.test'))).toEqual([])
    expect(policy).not.toContain('/map-tiles/area.pmtiles')
    expect(directiveOf(policy, 'worker-src')).toBe("worker-src 'self'")
    expect(directiveOf(policy, 'img-src')).toBe("img-src 'self' https://api.exemplo.test")
    expect(policy).toContain("frame-src 'none'")
    expect(EXTERNAL_CONNECT_ORIGIN).toEqual([])
  })

  test('sem a origem do mapa declarada, nada entra (o portal fica na grade)', () => {
    const withoutMap = buildContentSecurityPolicy({ ...ORIGINS, allowsInlineScript: false })
    const emptyMap = buildContentSecurityPolicy({
      ...ORIGINS,
      allowsInlineScript: false,
      mapTilesUrl: '  ',
    })

    expect(emptyMap).toBe(withoutMap)
  })

  /**
   * O contrato que recusa host externo: a CSP inteira, com todas as origens nossas declaradas, não
   * aceita nenhum provedor de mapa de terceiro nem curinga. A lista é dos provedores que um "mapa de
   * verdade" puxaria por hábito — se algum aparecer, alguém trocou o mapa próprio por terceiro.
   */
  test('recusa host externo de mapa e curinga em qualquer diretiva', () => {
    const policy = buildContentSecurityPolicy({
      ...ORIGINS,
      allowsInlineScript: false,
      mapTilesUrl: 'https://mapa.exemplo.test/map-tiles/area.pmtiles',
      storageBaseUrl: 'https://objetos.exemplo.test/bucket',
    })
    const sources = policy.split('; ').flatMap((directive) => directive.split(' ').slice(1))
    const allowedOrigins = new Set([
      'https://*.ingest.us.sentry.io',
      'https://api.exemplo.test',
      'https://auth.exemplo.test',
      'https://mapa.exemplo.test',
      'https://objetos.exemplo.test',
    ])

    for (const source of sources) {
      if (!/^(https?:|\*$|wss?:)/u.test(source)) continue
      expect(allowedOrigins.has(source)).toBe(true)
    }
    for (const thirdParty of THIRD_PARTY_MAP_HOSTS) expect(policy).not.toContain(thirdParty)
    expect(sources).not.toContain('*')
    expect(sources).not.toContain('https:')
    expect(sources).not.toContain('http:')
  })

  /** A variável do mapa apontando para provedor de terceiro derruba o build, não abre a CSP. */
  test('VITE_MAP_TILES_URL de terceiro é recusada', () => {
    for (const url of [
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      'https://api.maptiler.com/tiles/v3/tiles.json',
      'https://a.basemaps.cartocdn.com/dark_all',
      'https://api.mapbox.com/styles/v1',
      'https://build.protomaps.com/20240101.pmtiles',
    ]) {
      expect(() =>
        buildContentSecurityPolicy({ ...ORIGINS, allowsInlineScript: false, mapTilesUrl: url }),
      ).toThrow('provedor de mapa de terceiro')
    }
  })

  /** O código do portal não nomeia provedor de mapa de terceiro, nem em estilo nem em glifo. */
  test('nenhum host de mapa de terceiro no código do portal', async () => {
    const files = await listSourceFiles('src')

    for (const file of files) {
      /** A lista de recusa mora no serviço da CSP, que é quem a aplica. */
      if (file.endsWith('contentSecurityPolicy.service.ts')) continue
      const source = await readFile(file, 'utf8')
      for (const thirdParty of THIRD_PARTY_MAP_HOSTS) {
        if (source.includes(thirdParty)) throw new Error(`${file} cita ${thirdParty}`)
      }
    }
  })

  /** `'unsafe-inline'` existe **só** em `style-src`, e o script inline só no servidor de dev. */
  test('não permite script inline no bundle servido', () => {
    const served = buildContentSecurityPolicy({ ...ORIGINS, allowsInlineScript: false })
    const development = buildContentSecurityPolicy({ ...ORIGINS, allowsInlineScript: true })

    expect(served).toContain("script-src 'self'")
    expect(served).not.toContain("script-src 'self' 'unsafe-inline'")
    expect(development).toContain("script-src 'self' 'unsafe-inline'")
  })

  /**
   * A varredura é o que impede a diretiva de envelhecer calada: origem nova no código sem entrada no
   * `connect-src` seria descoberta pelo cliente, no celular dele, com o console fechado.
   */
  test('nenhuma origem https no código está fora da diretiva', async () => {
    const declared = new Set<string>([...EXTERNAL_CONNECT_ORIGIN, ...NON_FETCH_ORIGIN])
    const files = await listSourceFiles('src')

    for (const file of files) {
      const source = await readFile(file, 'utf8')
      for (const match of source.matchAll(/https:\/\/[a-z0-9.-]+/gu)) {
        const origin = match[0]
        /** O comentário cita as origens do painel para explicar a diferença — não é destino daqui. */
        if (file.endsWith('contentSecurityPolicy.service.ts')) continue
        expect(declared.has(origin)).toBe(true)
      }
    }
  })
})

function directiveOf(policy: string, name: string): string | undefined {
  return policy.split('; ').find((directive) => directive.startsWith(`${name} `))
}

async function listSourceFiles(directory: string): Promise<readonly string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files: string[] = []

  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await listSourceFiles(path)))
      continue
    }
    if (/\.(css|json|ts|tsx)$/u.test(entry.name)) files.push(path)
  }

  return files
}
