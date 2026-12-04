import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, type Plugin } from 'vite'

import {
  CONTENT_SECURITY_POLICY_FILE_NAME,
  buildContentSecurityPolicy,
} from './src/modules/shared/contentSecurityPolicy.service'

import {
  MAPLIBRE_SHARED_FILE_NAME,
  MAPLIBRE_WORKER_FILE_NAME,
  MAPLIBRE_WORKER_URL_DEFINE,
  buildMaplibreWorkerAssets,
} from './src/modules/shared/maplibreWorkerAssets.service'

const CONTENT_SECURITY_POLICY_HEADER = 'Content-Security-Policy'
const PWA_ICON_PATH = '/icons/icon-192.png'
const PWA_LARGE_ICON_PATH = '/icons/icon-512.png'
const PWA_THEME_COLOR = '#0B1F2A'
const API_PROXY = {
  '/api': {
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api/, ''),
    target: 'http://localhost:53001',
  },
}

/**
 * A CSP nasce aqui porque é aqui que as origens existem — o mesmo desenho do painel, e pela mesma
 * razão: `VITE_*` é inlinado no bundle e não chega ao contêiner que serve o `dist`.
 */
function contentSecurityPolicyPlugin(): Plugin {
  let servedPolicy = ''
  let developmentPolicy = ''

  return {
    name: 'transportada-client-content-security-policy',
    configResolved(config) {
      const readEnvironment = (name: string): string | undefined => {
        const value: unknown = config.env[name]
        return typeof value === 'string' ? value : undefined
      }
      const origins = {
        apiBaseUrl: readEnvironment('VITE_API_URL'),
        keycloakUrl: readEnvironment('VITE_KEYCLOAK_URL'),
        mapTilesUrl: readEnvironment('VITE_MAP_TILES_URL'),
        storageBaseUrl: readEnvironment('VITE_STORAGE_URL'),
      }
      servedPolicy = buildContentSecurityPolicy({ ...origins, allowsInlineScript: false })
      developmentPolicy = buildContentSecurityPolicy({ ...origins, allowsInlineScript: true })
    },
    configureServer(server) {
      server.middlewares.use((_request, response, next) => {
        response.setHeader(CONTENT_SECURITY_POLICY_HEADER, developmentPolicy)
        next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((_request, response, next) => {
        response.setHeader(CONTENT_SECURITY_POLICY_HEADER, servedPolicy)
        next()
      })
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: CONTENT_SECURITY_POLICY_FILE_NAME,
        source: servedPolicy,
      })
    },
  }
}

/**
 * Cópia por valor do plugin do painel (spec 348 T2). O worker do MapLibre 6 importa o `shared` pelo
 * caminho relativo, e o `?url` copia só o worker: sem este plugin o mapa não sobe fora do `vite dev`
 * (staging e produção, 15/09/2026). Os dois saem juntos e o bundle recebe o endereço por `define`.
 * `worker-src 'self'` da CSP basta: o arquivo é nosso, servido da própria origem.
 */
function maplibreWorkerAssetsPlugin(): Plugin {
  const requireFromConfig = createRequire(import.meta.url)
  const readDistribution = (fileName: string): string =>
    readFileSync(requireFromConfig.resolve(`maplibre-gl/dist/${fileName}`), 'utf8')
  const assets = buildMaplibreWorkerAssets({
    sharedSource: readDistribution(MAPLIBRE_SHARED_FILE_NAME),
    workerSource: readDistribution(MAPLIBRE_WORKER_FILE_NAME),
  })

  return {
    name: 'transportada-client-maplibre-worker-assets',
    apply: 'build',
    config: () => ({ define: { [MAPLIBRE_WORKER_URL_DEFINE]: JSON.stringify(assets.workerUrl) } }),
    generateBundle() {
      for (const file of assets.files) {
        this.emitFile({ type: 'asset', fileName: file.fileName, source: file.source })
      }
    },
  }
}

export default defineConfig({
  envDir: resolve(import.meta.dirname, '../..'),
  plugins: [
    react(),
    contentSecurityPolicyPlugin(),
    maplibreWorkerAssetsPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      devOptions: { enabled: true },
      includeAssets: ['icons/icon.svg', 'icons/icon-work-in-progress.svg', 'offline.html'],
      manifest: {
        name: 'Minhas entregas',
        short_name: 'Entregas',
        description: 'Acompanhamento de entregas para o contratante do frete.',
        start_url: '/',
        display: 'standalone',
        background_color: PWA_THEME_COLOR,
        theme_color: PWA_THEME_COLOR,
        icons: [
          { src: PWA_ICON_PATH, sizes: '192x192', type: 'image/png' },
          { src: PWA_LARGE_ICON_PATH, sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        /** Medido: o build com `autoUpdate` não os emite sozinho, e sem eles a versão nova espera todas as abas fecharem. */
        skipWaiting: true,
        clientsClaim: true,
        // O DSN do Sentry vem do servidor em tempo de execução: no precache ele congelaria o valor.
        // O mapa de ruas (~1 MB, chunk preguiçoso) não serve offline: sem telha ele cai na grade.
        globIgnores: [
          '**/runtime-config.js',
          '**/StreetMap*',
          '**/maplibre-*/**',
          '**/maplibre-gl-worker*',
        ],
        navigateFallback: '/index.html',
        /**
         * Nada de `runtimeCaching` para a API: entrega é estado que muda, e um cache aqui mostraria
         * "saiu para entrega" a quem já recebeu. O offline do portal é a casca, não o dado.
         */
        runtimeCaching: [],
      },
    }),
  ],
  resolve: {
    alias: { '@': resolve(import.meta.dirname, './src') },
  },
  server: { proxy: API_PROXY },
  preview: { proxy: API_PROXY },
})
