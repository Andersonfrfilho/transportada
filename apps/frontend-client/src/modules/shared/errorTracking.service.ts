/* Copyright (c) 2026 Ada Technology. MIT License. */
/**
 * Rastreio de erro do navegador (Sentry, projeto `transportada-web`).
 *
 * ⚠️ O DSN **não é compilado**: o `server.ts` o entrega em `/runtime-config.js` a partir de
 * `SENTRY_DSN`/`SENTRY_ENVIRONMENT` do serviço, e o bundle o lê de `window.__RUNTIME_CONFIG__`. Sem
 * DSN tudo é no-op — dev local, teste e smoke não falam com o Sentry.
 *
 * ⚠️ Cópia por valor entre `frontend-transportada`, `frontend-driver` e `frontend-landing`: as apps
 * não importam código uma da outra. Mudou aqui, mude nas outras duas.
 *
 * Regra de segurança §1: nada de dado pessoal sai do aparelho. O `beforeSend` apaga o usuário e do
 * pedido tudo menos método e caminho; o `beforeBreadcrumb` descarta console, digitação e clique (que
 * carregam texto da tela) e tira a query string das URLs; e o texto do evento passa por um
 * redator de e-mail, telefone, CPF/CNPJ e chave de acesso. Sem tracing e sem replay.
 *
 * O SDK entra por `import()`: fica fora do bundle de entrada (e, no motorista, fora do precache, que
 * tem orçamento) e só é baixado quando há DSN. Erro anterior ao carregamento do chunk não é capturado.
 */
export type ErrorTrackingConfig = {
  readonly dsn: string
  readonly environment: string
}

type ScrubbableEvent = Record<string, unknown>

type Breadcrumb = {
  category?: string | undefined
  data?: Record<string, unknown> | undefined
  message?: string | undefined
}

/** Categorias cujo texto vem da tela ou do console — onde mora o dado pessoal. */
const DROPPED_BREADCRUMB_CATEGORIES = new Set(['console', 'ui.click', 'ui.input'])
const URL_BREADCRUMB_FIELDS = ['url', 'from', 'to'] as const
const REDACTED = '[REDACTED]'

const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu
/** 11 dígitos ou mais, com ou sem pontuação: CPF, CNPJ, telefone, chave de acesso de 44 dígitos. */
const LONG_NUMBER_PATTERN = /\d(?:[\s.\-/()]{0,2}\d){10,}/gu

function redactText(value: string): string {
  return value.replace(EMAIL_PATTERN, REDACTED).replace(LONG_NUMBER_PATTERN, REDACTED)
}

function redactDeep(value: unknown): unknown {
  if (typeof value === 'string') return redactText(value)
  if (Array.isArray(value)) return value.map(redactDeep)
  if (typeof value !== 'object' || value === null) return value

  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, redactDeep(entry)]))
}

function stripQueryAndFragment(url: string): string {
  return url.split(/[?#]/u)[0] ?? ''
}

export function scrubErrorEvent(event: ScrubbableEvent): ScrubbableEvent {
  const withoutUser: ScrubbableEvent = { ...event }
  delete withoutUser['user']

  const request = withoutUser['request']
  if (typeof request === 'object' && request !== null) {
    const { method, url } = request as { method?: unknown; url?: unknown }
    withoutUser['request'] = {
      ...(typeof method === 'string' ? { method } : {}),
      ...(typeof url === 'string' ? { url: stripQueryAndFragment(url) } : {}),
    }
  }

  return redactDeep(withoutUser) as ScrubbableEvent
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category !== undefined && DROPPED_BREADCRUMB_CATEGORIES.has(breadcrumb.category)) {
    return null
  }

  const data = breadcrumb.data
  if (data === undefined) return breadcrumb

  const scrubbedData: Record<string, unknown> = { ...data }
  for (const field of URL_BREADCRUMB_FIELDS) {
    const value = scrubbedData[field]
    if (typeof value === 'string') scrubbedData[field] = stripQueryAndFragment(value)
  }

  return { ...breadcrumb, data: scrubbedData }
}

/** Lê o que o servidor entregou; qualquer coisa fora do formato é "sem rastreio", nunca exceção. */
export function readErrorTrackingConfig(source: unknown): ErrorTrackingConfig | undefined {
  if (typeof source !== 'object' || source === null) return undefined

  const { sentryDsn, sentryEnvironment } = source as {
    sentryDsn?: unknown
    sentryEnvironment?: unknown
  }
  if (typeof sentryDsn !== 'string' || sentryDsn.trim() === '') return undefined

  try {
    if (new URL(sentryDsn).protocol !== 'https:') return undefined
  } catch {
    return undefined
  }

  return {
    dsn: sentryDsn.trim(),
    environment:
      typeof sentryEnvironment === 'string' && sentryEnvironment.trim() !== ''
        ? sentryEnvironment.trim()
        : 'unknown',
  }
}

declare global {
  interface Window {
    __RUNTIME_CONFIG__?: unknown
  }
}

export async function initErrorTracking(
  source: unknown = typeof window === 'undefined' ? undefined : window.__RUNTIME_CONFIG__,
): Promise<boolean> {
  const config = readErrorTrackingConfig(source)
  if (config === undefined) return false

  const Sentry = await import('@sentry/react')

  Sentry.init({
    beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb) as typeof breadcrumb | null,
    beforeSend: (event) =>
      scrubErrorEvent(event as unknown as ScrubbableEvent) as unknown as typeof event,
    dsn: config.dsn,
    environment: config.environment,
    sendDefaultPii: false,
    tracesSampleRate: 0,
  })

  return true
}
