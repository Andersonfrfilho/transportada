/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * ⚠️ Cópia por valor do `server.ts` do painel — o estágio de runtime copia só `dist` e este arquivo,
 * então ele não pode importar de `src/`, nem de outra app.
 */
const DISTRIBUTION_DIRECTORY = new URL('./dist/', import.meta.url)
const INDEX_PATH = 'index.html'
const HEALTH_PATH = '/health/live'
/**
 * O DSN do Sentry e o ambiente chegam por variável do serviço e são entregues em tempo de execução —
 * nunca compilados no bundle. `public/runtime-config.js` é o valor vazio de dev e de build.
 */
const RUNTIME_CONFIG_PATH = '/runtime-config.js'
const DEFAULT_PORT = 8080
const IMMUTABLE_ASSET_PREFIX = '/assets/'
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable'
const REVALIDATE_CACHE_CONTROL = 'no-cache'
const CONTENT_SECURITY_POLICY_PATH = 'content-security-policy.txt'

// A diretiva é composta no build, onde as origens da API e do Keycloak existem — aqui elas não
// chegam, porque `VITE_*` é inlinado no bundle. Sem o arquivo o servidor não sobe: publicar sem CSP
// seria a falha silenciosa que este arquivo existe para impedir.
const contentSecurityPolicyFile = Bun.file(
  new URL(CONTENT_SECURITY_POLICY_PATH, DISTRIBUTION_DIRECTORY),
)
if (!(await contentSecurityPolicyFile.exists())) {
  throw new Error('FRONTEND_MISSING_CONTENT_SECURITY_POLICY')
}
const contentSecurityPolicy = (await contentSecurityPolicyFile.text()).trim()
if (contentSecurityPolicy === '') {
  throw new Error('FRONTEND_EMPTY_CONTENT_SECURITY_POLICY')
}

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': contentSecurityPolicy,
  // Aqui as três capacidades são negadas, ao contrário do painel: o portal do cliente não bipa
  // etiqueta (isso é o separador), não rastreia ninguém (quem manda posição é o celular do
  // motorista, no outro app) e não grava áudio. Capacidade aberta que a tela não usa é carona
  // esperando alguém seis meses adiante.
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
}

const port = Number(Bun.env.PORT ?? DEFAULT_PORT)

/** `<` escapado: o valor nunca fecha o `<script>` nem vira marcação, venha o que vier da variável. */
const runtimeConfigScript = `window.__RUNTIME_CONFIG__ = ${JSON.stringify({
  sentryDsn: Bun.env.SENTRY_DSN?.trim() ?? '',
  sentryEnvironment: Bun.env.SENTRY_ENVIRONMENT?.trim() ?? '',
}).replace(/</gu, '\\u003c')}\n`

Bun.serve({
  port,
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === HEALTH_PATH) {
      return respond(new Response('ok'), REVALIDATE_CACHE_CONTROL)
    }
    if (url.pathname === RUNTIME_CONFIG_PATH) {
      return respond(
        new Response(runtimeConfigScript, {
          headers: { 'Content-Type': 'text/javascript; charset=utf-8' },
        }),
        REVALIDATE_CACHE_CONTROL,
      )
    }

    const asset = resolveAsset(url.pathname)
    if (await asset.exists()) {
      return respond(new Response(asset), cacheControlFor(url.pathname))
    }

    // Navegação de rota do SPA não tem arquivo correspondente: cai no index sem cache.
    return respond(new Response(resolveAsset(`/${INDEX_PATH}`)), REVALIDATE_CACHE_CONTROL)
  },
})

function resolveAsset(pathname: string): Bun.BunFile {
  const relativePath = pathname === '/' ? INDEX_PATH : pathname.replace(/^\/+/, '')
  const resolved = new URL(relativePath, DISTRIBUTION_DIRECTORY)
  // Barra o path traversal: qualquer caminho que escape do diretório do build vira o index.
  if (!resolved.pathname.startsWith(DISTRIBUTION_DIRECTORY.pathname)) {
    return Bun.file(new URL(INDEX_PATH, DISTRIBUTION_DIRECTORY))
  }
  return Bun.file(resolved)
}

function cacheControlFor(pathname: string): string {
  return pathname.startsWith(IMMUTABLE_ASSET_PREFIX)
    ? IMMUTABLE_CACHE_CONTROL
    : REVALIDATE_CACHE_CONTROL
}

function respond(response: Response, cacheControl: string): Response {
  for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(header, value)
  }
  response.headers.set('Cache-Control', cacheControl)
  return response
}
