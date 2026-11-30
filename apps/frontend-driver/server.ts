/* Cópia por valor de apps/frontend-client/server.ts (ADR-0075 §7). */
/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * ⚠️ O estágio de runtime copia só `dist` e este arquivo, então ele não pode importar de `src/`,
 * nem de outra app.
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

/**
 * ADR-0075 §4: câmera e posição abertas para a própria origem (o canhoto e o carimbo da entrega), o
 * valor do painel; spec 264 (D11): o microfone também, para o áudio da conversa. HSTS sem `includeSubDomains` e sem `preload`: a zona é da instalação.
 */
const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': contentSecurityPolicy,
  'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=(self)',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000',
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

    /**
     * Segurança L7 (spec 189 T9.2): `resolveAsset` monta `new URL(...)` a partir do `pathname` cru
     * — caminho malformado (ex.: `/..%2f`, barra invertida, percent-encoding inválido) não pode
     * derrubar o servidor estático com uma exceção não tratada. Vira `400` comum, sem cache, nunca
     * `500` nem stack trace de volta ao cliente.
     */
    try {
      const asset = resolveAsset(url.pathname)
      if (await asset.exists()) {
        return respond(new Response(asset), cacheControlFor(url.pathname))
      }
    } catch {
      return respond(new Response('Bad Request', { status: 400 }), REVALIDATE_CACHE_CONTROL)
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

/** O `sw.js` fica na raiz do `dist`, fora de `/assets/`: sai com `no-cache` e a versão nova chega. */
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
