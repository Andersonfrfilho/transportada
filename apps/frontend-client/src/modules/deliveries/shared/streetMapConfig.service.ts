/* Copyright (c) 2026 Ada Technology. MIT License. */

/**
 * O mapa de ruas só existe quando o build recebeu `VITE_MAP_TILES_URL` (spec 348 D1). Sem ela — ou
 * com valor ilegível — o portal fica na grade desenhada por nós (D3), nunca em tela vazia.
 *
 * ⚠️ O arquivo é sempre **absoluto**: o `Dockerfile` do portal copia só o `dist`, que não traz o
 * PMTiles, então um caminho relativo (`/map-tiles/area.pmtiles`, o padrão do painel em dev) cairia
 * no `index.html`. Por isso não há padrão aqui: ausente é "sem mapa de ruas".
 */
const TILES_FILE = '/map-tiles/area.pmtiles'

export function resolveMapTilesUrl(declared: string | undefined): string | null {
  const value = declared?.trim() ?? ''
  if (value === '') return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.pathname.endsWith('.pmtiles') ? url.toString() : new URL(TILES_FILE, url).toString()
  } catch {
    return null
  }
}

/** Lida no módulo porque `VITE_*` é inlinado no build: não muda em tempo de execução. */
export const MAP_TILES_URL: string | null = resolveMapTilesUrl(import.meta.env.VITE_MAP_TILES_URL)
