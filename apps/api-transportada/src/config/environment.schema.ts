/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

import { DATABASE_POOL_DEFAULTS } from '../database/database-pool.constant'
import { IDENTITY_RATE_LIMIT_DEFAULTS } from '../identity/shared/identity-rate-limit.constant'
import { REQUEST_TIMEOUT_SECONDS } from '../shared/api.constant'
import {
  CLIENT_IP_SOURCES,
  DEFAULT_CLIENT_IP_POLICY,
  MAX_TRUSTED_PROXY_HOPS,
} from '../shared/client-ip.constant'
import type { ApiEnvironment } from '../shared/api.types'
import { AUDIO_TRANSCRIPTION_DEFAULT_MAX_DURATION_MS } from '../shared/conversation-audio-transcription.constant'
import {
  DEFAULT_NFSE_PROVIDER_API_VERSION,
  NFSE_NOTA_RP_API_VERSIONS,
} from '../shared/nfse-provider-api-version.constant'
import { parseCryptographicConfiguration } from './cryptographic-configuration.schema'

const POSTGRESQL_PROTOCOLS = ['postgres:', 'postgresql:'] as const
const DEFAULT_SERVICE_CLIENT_IDS = 'transportada-worker,transportada-worker-cnh-picture'
const CLIENT_ID_PATTERN = /^[A-Za-z0-9._-]{1,255}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** Spec 191: o mesmo intervalo do teto do e-mail com contratantes, para toda rota com teto no env. */
function rateLimitMaxRequests(defaultValue: number): z.ZodType<number, unknown> {
  return z.coerce.number().int().min(1).max(10_000).default(defaultValue)
}

/** Acima de um dia, a limpeza do worker apagaria a janela viva — ela só conhece esse teto. */
function rateLimitWindowSeconds(defaultValue: number): z.ZodType<number, unknown> {
  return z.coerce.number().int().min(60).max(86_400).default(defaultValue)
}

/** Vazio é o padrão e significa desligado; preenchido e torto derruba o boot. */
function optionalUrl(name: string): z.ZodType<string | undefined, string | undefined> {
  return z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || URL.canParse(value), {
      message: `${name} must be a valid URL`,
    })
    .optional()
}

/** Declarada e vazia é ausência: o `.env.example` escreve o padrão desligado sem derrubar o boot. */
function optionalText(): z.ZodType<string | undefined, string | undefined> {
  return z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .optional()
}

const environmentSchema = z.object({
  /** Origem do painel: dela saem as marcas do rodapé do e-mail da ocorrência. Ausente, o rodapé é só texto. */
  APP_BASE_URL: optionalUrl('APP_BASE_URL'),
  APP_ENV: z.string().trim().min(1).default('local'),
  /** Spec 348 T6: o endereço do portal da contratante, citado pelo bot do WhatsApp. Ausente, a resposta sai sem o link. */
  CONTRACTOR_PORTAL_URL: optionalUrl('CONTRACTOR_PORTAL_URL'),
  APP_PORT: z.coerce.number().int().min(0).max(65_535).default(53_001),
  // Não declarar é a forma de manter a rota de arranque morta; declarar em branco é engano de
  // configuração e derruba o boot. Nunca `.trim()`: espaço faz parte do segredo comparado.
  BOOTSTRAP_TOKEN: z
    .string()
    .refine((value) => value.trim() !== '', { message: 'BOOTSTRAP_TOKEN must not be blank' })
    .optional(),
  DATABASE_URL: z
    .string()
    .url()
    .refine(
      (value) =>
        POSTGRESQL_PROTOCOLS.includes(
          new URL(value).protocol as (typeof POSTGRESQL_PROTOCOLS)[number],
        ),
      {
        message: 'DATABASE_URL must use PostgreSQL',
      },
    ),
  /**
   * Spec 137: o pool e os tempos do banco são explícitos. Sem eles o Bun SQL espera conexão para
   * sempre (`idleTimeout: 0`), e o pedido morria nos 10 s do `server.timeout` sem resposta nem log.
   */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(DATABASE_POOL_DEFAULTS.max),
  DATABASE_CONNECT_TIMEOUT_SECONDS: z.coerce
    .number()
    .int()
    .min(1)
    .max(30)
    .default(DATABASE_POOL_DEFAULTS.connectTimeoutSeconds),
  // Abaixo dos 10 s da requisição: acima dele o socket fecha antes de o 503 ter chance de sair.
  DATABASE_QUERY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(REQUEST_TIMEOUT_SECONDS * 1000 - 1000)
    .default(DATABASE_POOL_DEFAULTS.queryTimeoutMs),
  // Lista separada por vírgula: painel e landing são origens diferentes e as duas precisam de CORS.
  // Cada uma valida sozinha — uma origem torta na lista não pode abrir a porta pras outras.
  FRONTEND_ORIGIN: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin !== ''),
    )
    .refine((origins) => origins.length > 0, { message: 'FRONTEND_ORIGIN must not be blank' })
    .refine((origins) => origins.every(isTrustedFrontendOrigin), {
      message:
        'FRONTEND_ORIGIN must be a comma-separated list of canonical HTTPS origins or HTTP localhost origins',
    })
    .transform((origins) => origins as [string, ...string[]]),
  KEYCLOAK_ADMIN_CLIENT_ID: z.string().trim().min(1),
  KEYCLOAK_ADMIN_CLIENT_SECRET: z.string().trim().min(1),
  KEYCLOAK_AUDIENCE: z.string().trim().min(1),
  /**
   * Spec 082 T0.1: o cliente público do aplicativo do motorista (ADR-0047 — cada serviço é um
   * cliente). Opcional: instalação que não publica o aplicativo simplesmente omite o bloco, e o app
   * recusa aquela instalação. Exigi-la derrubaria o boot de toda API já em produção.
   */
  KEYCLOAK_MOBILE_CLIENT_ID: z.string().trim().min(1).optional(),
  KEYCLOAK_ISSUER: z.string().refine(isTrustedIdentityUrl, {
    message: 'KEYCLOAK_ISSUER must be an HTTPS URL or an HTTP localhost URL',
  }),
  KEYCLOAK_JWKS_URI: z.string().refine(isTrustedIdentityUrl, {
    message: 'KEYCLOAK_JWKS_URI must be an HTTPS URL or an HTTP localhost URL',
  }),
  // Ausente mantém a rota de arranque morta (ADR-0022) — a empresa do ambiente é opcional aqui.
  PROVISION_COMPANY_ID: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || UUID_PATTERN.test(value), {
      message: 'PROVISION_COMPANY_ID must be a valid UUID',
    })
    .optional(),
  // Marca e modelo da FIPE mudam em escala de mês, daí o padrão de trinta dias. Zero desliga o
  // cache — é a saída para depurar contra o provedor de verdade, e não contra a memória do processo.
  FLEET_VEHICLE_CATALOG_CACHE_HOURS: z.coerce.number().int().min(0).max(8_760).default(720),
  // Spec 145 D14: mesmo formato e limites do worker — o lease que a API usa para reabrir planta parada
  // é derivado deste número e precisa ser o mesmo do worker.
  CARGO_LAYOUT_TIME_BUDGET_MS: z.coerce.number().int().min(1_000).max(600_000).default(120_000),
  // Spec 150 RF18: teto do e-mail com contratantes por empresa e usuário. Janela acima de um dia
  // seria apagada viva pela limpeza do worker, que só conhece esse teto.
  RATE_LIMIT_CONTRACTOR_MAIL_MAX: z.coerce.number().int().min(1).max(10_000).default(20),
  RATE_LIMIT_CONTRACTOR_MAIL_WINDOW_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(86_400)
    .default(3_600),
  // Spec 191 RF12: teto e janela das rotas anônimas de identidade, contados por IP (e, na
  // recuperação, também pelo alvo) no Postgres. Escopo e store são literais da rota.
  RATE_LIMIT_LOGIN_CHALLENGES_IP_MAX: rateLimitMaxRequests(
    IDENTITY_RATE_LIMIT_DEFAULTS.loginChallengesIp.maxRequests,
  ),
  RATE_LIMIT_LOGIN_CHALLENGES_IP_WINDOW_SECONDS: rateLimitWindowSeconds(
    IDENTITY_RATE_LIMIT_DEFAULTS.loginChallengesIp.windowSeconds,
  ),
  RATE_LIMIT_LOGIN_HINTS_TARGET_MAX: rateLimitMaxRequests(
    IDENTITY_RATE_LIMIT_DEFAULTS.loginHintsTarget.maxRequests,
  ),
  RATE_LIMIT_LOGIN_HINTS_TARGET_WINDOW_SECONDS: rateLimitWindowSeconds(
    IDENTITY_RATE_LIMIT_DEFAULTS.loginHintsTarget.windowSeconds,
  ),
  RATE_LIMIT_LOGIN_HINTS_IP_MAX: rateLimitMaxRequests(
    IDENTITY_RATE_LIMIT_DEFAULTS.loginHintsIp.maxRequests,
  ),
  RATE_LIMIT_LOGIN_HINTS_IP_WINDOW_SECONDS: rateLimitWindowSeconds(
    IDENTITY_RATE_LIMIT_DEFAULTS.loginHintsIp.windowSeconds,
  ),
  RATE_LIMIT_USER_ACTIVATION_IP_MAX: rateLimitMaxRequests(
    IDENTITY_RATE_LIMIT_DEFAULTS.userActivationIp.maxRequests,
  ),
  RATE_LIMIT_USER_ACTIVATION_IP_WINDOW_SECONDS: rateLimitWindowSeconds(
    IDENTITY_RATE_LIMIT_DEFAULTS.userActivationIp.windowSeconds,
  ),
  RATE_LIMIT_PASSWORD_RESETS_IP_MAX: rateLimitMaxRequests(
    IDENTITY_RATE_LIMIT_DEFAULTS.passwordResetsIp.maxRequests,
  ),
  RATE_LIMIT_PASSWORD_RESETS_IP_WINDOW_SECONDS: rateLimitWindowSeconds(
    IDENTITY_RATE_LIMIT_DEFAULTS.passwordResetsIp.windowSeconds,
  ),
  RATE_LIMIT_PASSWORD_RESETS_TARGET_MAX: rateLimitMaxRequests(
    IDENTITY_RATE_LIMIT_DEFAULTS.passwordResetsTarget.maxRequests,
  ),
  RATE_LIMIT_PASSWORD_RESETS_TARGET_WINDOW_SECONDS: rateLimitWindowSeconds(
    IDENTITY_RATE_LIMIT_DEFAULTS.passwordResetsTarget.windowSeconds,
  ),
  RATE_LIMIT_PASSWORD_RESET_CONFIRM_IP_MAX: rateLimitMaxRequests(
    IDENTITY_RATE_LIMIT_DEFAULTS.passwordResetConfirmIp.maxRequests,
  ),
  RATE_LIMIT_PASSWORD_RESET_CONFIRM_IP_WINDOW_SECONDS: rateLimitWindowSeconds(
    IDENTITY_RATE_LIMIT_DEFAULTS.passwordResetConfirmIp.windowSeconds,
  ),
  // ADR-0076 §6: de qual cabeçalho sai o IP do cliente (a chave do rate limit anônimo e o IP da
  // trilha). O padrão é a topologia medida — só o edge do Railway, que escreve `x-real-ip`.
  // Cloudflare com proxy ligado na frente pede `cf-connecting-ip`; outro proxy que anexa a
  // `x-forwarded-for` pede a cadeia com `TRUSTED_PROXY_HOPS` saltos contados do fim.
  CLIENT_IP_SOURCE: z.enum(CLIENT_IP_SOURCES).default(DEFAULT_CLIENT_IP_POLICY.source),
  TRUSTED_PROXY_HOPS: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_TRUSTED_PROXY_HOPS)
    .default(DEFAULT_CLIENT_IP_POLICY.trustedProxyHops),
  // Sem token: a BrasilAPI que espelha a tabela FIPE é pública.
  FLEET_VEHICLE_CATALOG_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedLookupUrl(value), {
      message: 'FLEET_VEHICLE_CATALOG_URL must be an HTTPS URL or an HTTP localhost URL',
    })
    .optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  // Endereço público desta instalação, por onde a prefeitura devolve o postback de NFS-e. Vazio
  // significa callback não publicado, e aí a rota anônima nem é registrada. Não é segredo — o
  // segredo é o token opaco por empresa, que vive no banco e nunca sai em variável de ambiente.
  NFSE_CALLBACK_BASE_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedLookupUrl(value), {
      message: 'NFSE_CALLBACK_BASE_URL must be an HTTPS URL or an HTTP localhost URL',
    })
    .optional(),
  // Versão da API da Nota RP que as emissões NOVAS usam (ADR 0098). A tentativa grava a versão com que
  // nasceu em `providerConfig`, e consulta, cancelamento e documentos seguem a da tentativa — voltar
  // esta variável não faz a v2 consultar `id_nota` da v3. Em branco vale v2.
  NFSE_PROVIDER_API_VERSION: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.enum(NFSE_NOTA_RP_API_VERSIONS).default(DEFAULT_NFSE_PROVIDER_API_VERSION),
  ),
  // Trava de uma viagem por vez no pedido de prorrogação do motorista. Desligada por padrão; ligar é
  // `true` e reiniciar a API. O corte é a nota do motorista (0-100): abaixo dele (ou sem nota), só a
  // viagem em andamento. O escritório nunca é travado.
  DRIVER_TRIP_LOCK_ENABLED: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.enum(['true', 'false']).default('false'),
  ),
  /**
   * ADR-0047, emenda 2026-11-05: emitir MDF-e sozinho é decisão fiscal do dono. A API recusa a rota
   * automática enquanto a chave estiver desligada, mesmo que o worker a ligue por engano.
   */
  MDFE_AUTO_ISSUE_ENABLED: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.enum(['true', 'false']).default('false'),
  ),
  DRIVER_REMINDERS_ENABLED: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.enum(['true', 'false']).default('false'),
  ),
  /**
   * ADR-0047, emenda 2026-11-05: o papel de realm sozinho não faz um service account — o `azp` do
   * token precisa estar nesta lista. Não é segredo: o padrão são os dois clients do worker.
   */
  SERVICE_CLIENT_IDS: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z
      .string()
      .default(DEFAULT_SERVICE_CLIENT_IDS)
      .transform((value) =>
        value
          .split(',')
          .map((clientId) => clientId.trim())
          .filter((clientId) => clientId !== ''),
      )
      .refine((clientIds) => clientIds.every((clientId) => CLIENT_ID_PATTERN.test(clientId)), {
        message: 'SERVICE_CLIENT_IDS must be a comma-separated list of Keycloak client ids',
      }),
  ),
  DRIVER_TRIP_LOCK_MIN_SCORE: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.coerce.number().min(0).max(100).default(70),
  ),
  // Spec 264: teto de duração do áudio transcrito, só informado pela API (o worker aplica o mesmo valor).
  AUDIO_TRANSCRIPTION_MAX_DURATION_MS: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.coerce
      .number()
      .int()
      .min(1_000)
      .max(3_600_000)
      .default(AUDIO_TRANSCRIPTION_DEFAULT_MAX_DURATION_MS),
  ),
  // Endereço público desta instalação, usado para publicar no provedor de identidade a URL da foto
  // de perfil. Não é adivinhável a partir do request: atrás de proxy o `Host` é o do proxy, e o
  // realm guardaria um endereço interno que ninguém alcança. Vazio significa foto gravada aqui e
  // atributo não escrito — a tela continua mostrando o avatar.
  API_PUBLIC_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedLookupUrl(value), {
      message: 'API_PUBLIC_URL must be an HTTPS URL or an HTTP localhost URL',
    })
    .optional(),
  // Terceiro degrau da busca de CEP: só é consultado quando o banco da instalação não soube o
  // endereço inteiro. Vazio desliga aquele provedor — os dois vazios deixam a escada terminar em
  // casa, e o operador digita. Nenhum dos dois pede token: BrasilAPI e ViaCEP são públicos.
  /**
   * O Photon, para achar a coordenada da casa do motorista uma vez por ficha (spec 097 D6).
   *
   * ⚠️ Ausente é "esta instalação não preenche coordenada" — e o cadastro segue igual, sem ela.
   * Serviço que não existe não pode derrubar salvamento de motorista.
   */
  DRIVER_ADDRESS_LOOKUP_URL: z
    .string()
    .url()
    .optional()
    .refine(
      (value) =>
        value === undefined || value.startsWith('https://') || value.startsWith('http://localhost'),
      { message: 'DRIVER_ADDRESS_LOOKUP_URL must be an HTTPS URL or an HTTP localhost URL' },
    ),
  POSTAL_CODE_AWESOME_API_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedLookupUrl(value), {
      message: 'POSTAL_CODE_AWESOME_API_URL must be an HTTPS URL or an HTTP localhost URL',
    })
    .optional(),
  POSTAL_CODE_BRASIL_API_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedLookupUrl(value), {
      message: 'POSTAL_CODE_BRASIL_API_URL must be an HTTPS URL or an HTTP localhost URL',
    })
    .optional(),
  POSTAL_CODE_VIA_CEP_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedLookupUrl(value), {
      message: 'POSTAL_CODE_VIA_CEP_URL must be an HTTPS URL or an HTTP localhost URL',
    })
    .optional(),
  // O e-mail sai só do worker, que guarda remetente e chave do provedor. A API apenas enfileira, e
  // esta chave diz se o canal é oferecido no fan-out — ligada sem worker configurado, a entrega
  // falha alto lá, com o código do provedor no log.
  EMAIL_CHANNEL_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  /**
   * Spec 268: fora de produção, o e-mail de ocorrência da contratante sai pelo SMTP do worker (Mailpit)
   * quando a empresa não tem o Resend pronto. Opt-in; o remetente é o mesmo `EMAIL_FROM` do worker.
   */
  CONTRACTOR_MAIL_SANDBOX_SMTP: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  EMAIL_FROM: optionalText(),
  // Segredo compartilhado com o provedor de entrega, para o recibo. Ausente, a rota de webhook nem
  // é publicada pelo módulo: sem com o que verificar assinatura, aceitar corpo seria aceitar
  // qualquer um dizendo que a mensagem chegou.
  NOTIFICATION_WEBHOOK_SECRET: optionalText(),
  // Segredo do Cloudflare Turnstile para a candidatura pública de agregado. Ausente, a rota aceita
  // sem verificar (dev local, onde não dá pra resolver o desafio contra a API real do Cloudflare) —
  // em produção configurar é o que fecha a porta pra submissão automatizada em massa.
  TURNSTILE_SECRET_KEY: optionalText(),
  /**
   * Spec 069, degrau 2 da escada: a precisão fina, comprada **só quando um humano marca** a parada
   * como errada. Vazia, a marca responde que a precisão fina não está disponível e oferece o pino
   * manual — nada quebra, e o produto segue roteirizando com precisão de CEP.
   *
   * ⚠️ Nunca com prefixo `VITE_`: o Vite inlina o literal no bundle (`security.md` §4).
   */
  GOOGLE_MAPS_API_KEY: optionalText(),
  // Assina o access token da conta do agregado (`@adatechnology/user-module`, 064/T1) — schema
  // isolado, sem relação com o JWT do Keycloak. Ausente, o módulo não é montado: a conta do
  // agregado ainda não existe como rota, em vez de subir com segredo vazio.
  USER_ACCESS_TOKEN_SECRET: optionalText(),
  // Serviço de OCR self-hosted (Tesseract, sem chave) que lê CNH/CRLV pra pré-preencher e conferir
  // contra o declarado. Ausente, o upload nunca extrai nem aprova sozinho — só revisão manual.
  AGGREGATE_DOCUMENT_OCR_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedLookupUrl(value), {
      message: 'AGGREGATE_DOCUMENT_OCR_URL must be an HTTPS URL or an HTTP localhost URL',
    })
    .optional(),
  // Spec 062: a Graph API da Meta. Sem segredo aqui — o token é por empresa e vive selado no banco.
  // A versão tem padrão porque a Meta a exige no caminho e ela envelhece; a base existe para apontar
  // para um mock local em dev, e ausente significa a Graph API de verdade.
  WHATSAPP_API_VERSION: z
    .string()
    .trim()
    .regex(/^v[0-9]{1,3}\.[0-9]{1,3}$/u, { message: 'WHATSAPP_API_VERSION must look like v23.0' })
    .default('v23.0'),
  /**
   * Spec 062 T006 — os dois segredos do **aplicativo** da Meta, e por isso variáveis de ambiente,
   * não linhas por empresa: um app da Meta assina o webhook de **todos** os números que ele
   * administra, e o verify token é da assinatura do webhook, que também é do app. O que é por
   * empresa é o token de acesso do número, e esse continua selado no banco.
   *
   * Fail-closed por ausência: sem os dois, a rota do webhook **não é registrada** — publicar uma
   * rota pública que aceita qualquer corpo é pior que não ter webhook.
   */
  /**
   * Spec 281 T4b: o Evolution do ambiente. Com os dois, a API cria a instância da empresa sozinha
   * ("Criar e conectar" na tela); sem um deles a tela cai na digitação manual. A chave é a **global**
   * do serviço Evolution, só da API — nunca vai ao banco, ao navegador nem a log.
   */
  EVOLUTION_BASE_URL: optionalText(),
  EVOLUTION_GLOBAL_API_KEY: optionalText(),
  WHATSAPP_APP_SECRET: optionalText(),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: optionalText(),
  WHATSAPP_BASE_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedLookupUrl(value), {
      message: 'WHATSAPP_BASE_URL must be an HTTPS URL or an HTTP localhost URL',
    })
    .optional(),
  // Par compartilhado com o worker: o prefixo nomeia a trilha do ambiente, e sem os dois o módulo
  // fica sem broker. Opcional para o ambiente de teste subir sem RabbitMQ.
  QUEUE_PREFIX: optionalText(),
  /**
   * O `/route` do OSRM, para desenhar a linha da estrada no mapa da viagem (spec 079).
   *
   * ⚠️ Validado como **infraestrutura**, não como provedor de consulta: é o mesmo serviço que o
   * worker usa para a matriz, na rede interna da instalação (`http://osrm.railway.internal:5000`),
   * e `isTrustedLookupUrl` — que exige HTTPS ou localhost — o recusaria. A regra estrita existe
   * para onde vai dado vindo do usuário; aqui saem coordenadas que a própria API calculou, para um
   * endereço que só o operador configura.
   *
   * Vazio é o padrão: sem ele o mapa desenha o que já desenha hoje, linhas retas entre as paradas,
   * e diz na tela que são retas.
   */
  ROUTING_MATRIX_URL: optionalUrl('ROUTING_MATRIX_URL'),
  RABBITMQ_URL: optionalText(),
  LOG_SINK_URL: optionalUrl('LOG_SINK_URL'),
  SENTRY_DSN: optionalUrl('SENTRY_DSN'),
  SENTRY_ENVIRONMENT: optionalText(),
  VAPID_PUBLIC_KEY: optionalText(),
  VAPID_PRIVATE_KEY: optionalText(),
  VAPID_SUBJECT: optionalText(),
})

const validatedEnvironmentSchema = environmentSchema.superRefine((environment, context) => {
  if (!environment.CONTRACTOR_MAIL_SANDBOX_SMTP) return
  if (environment.APP_ENV === 'production') {
    context.addIssue({
      code: 'custom',
      message: 'The contractor mail sandbox is forbidden in production',
      path: ['CONTRACTOR_MAIL_SANDBOX_SMTP'],
    })
  }
  if (environment.EMAIL_FROM === undefined) {
    context.addIssue({
      code: 'custom',
      message: 'The contractor mail sandbox requires EMAIL_FROM',
      path: ['EMAIL_FROM'],
    })
  }
})

export function parseEnvironment(environment: Record<string, string | undefined>): ApiEnvironment {
  const parsed = validatedEnvironmentSchema.parse(environment)
  const cryptography = parseCryptographicConfiguration(environment)

  return {
    appEnv: parsed.APP_ENV,
    bootstrapToken: parsed.BOOTSTRAP_TOKEN,
    cargoLayoutTimeBudgetMs: parsed.CARGO_LAYOUT_TIME_BUDGET_MS,
    clientIpPolicy: {
      source: parsed.CLIENT_IP_SOURCE,
      trustedProxyHops: parsed.TRUSTED_PROXY_HOPS,
    },
    companyId: parsed.PROVISION_COMPANY_ID,
    contractorMailRateLimit: {
      maxRequests: parsed.RATE_LIMIT_CONTRACTOR_MAIL_MAX,
      windowSeconds: parsed.RATE_LIMIT_CONTRACTOR_MAIL_WINDOW_SECONDS,
    },
    ...(parsed.CONTRACTOR_MAIL_SANDBOX_SMTP && parsed.EMAIL_FROM !== undefined
      ? { contractorMailSandbox: { fromAddress: parsed.EMAIL_FROM } }
      : {}),
    cryptography,
    databaseUrl: parsed.DATABASE_URL,
    databasePool: {
      connectTimeoutSeconds: parsed.DATABASE_CONNECT_TIMEOUT_SECONDS,
      max: parsed.DATABASE_POOL_MAX,
      queryTimeoutMs: parsed.DATABASE_QUERY_TIMEOUT_MS,
    },
    emailChannelEnabled: parsed.EMAIL_CHANNEL_ENABLED,
    frontendOrigins: parsed.FRONTEND_ORIGIN,
    identityRateLimits: {
      loginChallengesIp: {
        maxRequests: parsed.RATE_LIMIT_LOGIN_CHALLENGES_IP_MAX,
        windowSeconds: parsed.RATE_LIMIT_LOGIN_CHALLENGES_IP_WINDOW_SECONDS,
      },
      loginHintsTarget: {
        maxRequests: parsed.RATE_LIMIT_LOGIN_HINTS_TARGET_MAX,
        windowSeconds: parsed.RATE_LIMIT_LOGIN_HINTS_TARGET_WINDOW_SECONDS,
      },
      loginHintsIp: {
        maxRequests: parsed.RATE_LIMIT_LOGIN_HINTS_IP_MAX,
        windowSeconds: parsed.RATE_LIMIT_LOGIN_HINTS_IP_WINDOW_SECONDS,
      },
      passwordResetConfirmIp: {
        maxRequests: parsed.RATE_LIMIT_PASSWORD_RESET_CONFIRM_IP_MAX,
        windowSeconds: parsed.RATE_LIMIT_PASSWORD_RESET_CONFIRM_IP_WINDOW_SECONDS,
      },
      passwordResetsIp: {
        maxRequests: parsed.RATE_LIMIT_PASSWORD_RESETS_IP_MAX,
        windowSeconds: parsed.RATE_LIMIT_PASSWORD_RESETS_IP_WINDOW_SECONDS,
      },
      passwordResetsTarget: {
        maxRequests: parsed.RATE_LIMIT_PASSWORD_RESETS_TARGET_MAX,
        windowSeconds: parsed.RATE_LIMIT_PASSWORD_RESETS_TARGET_WINDOW_SECONDS,
      },
      userActivationIp: {
        maxRequests: parsed.RATE_LIMIT_USER_ACTIVATION_IP_MAX,
        windowSeconds: parsed.RATE_LIMIT_USER_ACTIVATION_IP_WINDOW_SECONDS,
      },
    },
    keycloak: {
      admin: {
        clientId: parsed.KEYCLOAK_ADMIN_CLIENT_ID,
        clientSecret: parsed.KEYCLOAK_ADMIN_CLIENT_SECRET,
      },
      audience: parsed.KEYCLOAK_AUDIENCE,
      issuer: parsed.KEYCLOAK_ISSUER,
      ...(parsed.KEYCLOAK_MOBILE_CLIENT_ID === undefined
        ? {}
        : { mobileClientId: parsed.KEYCLOAK_MOBILE_CLIENT_ID }),
      jwksUri: parsed.KEYCLOAK_JWKS_URI,
    },
    logLevel: parsed.LOG_LEVEL,
    messaging:
      parsed.QUEUE_PREFIX === undefined || parsed.RABBITMQ_URL === undefined
        ? undefined
        : { queuePrefix: parsed.QUEUE_PREFIX, url: parsed.RABBITMQ_URL },
    apiPublicUrl: parsed.API_PUBLIC_URL,
    driverAddressLookupUrl: parsed.DRIVER_ADDRESS_LOOKUP_URL,
    audioTranscriptionMaxDurationMs: parsed.AUDIO_TRANSCRIPTION_MAX_DURATION_MS,
    nfseCallbackBaseUrl: parsed.NFSE_CALLBACK_BASE_URL,
    driverTripLockEnabled: parsed.DRIVER_TRIP_LOCK_ENABLED === 'true',
    driverTripLockMinScore: parsed.DRIVER_TRIP_LOCK_MIN_SCORE,
    mdfeAutoIssueEnabled: parsed.MDFE_AUTO_ISSUE_ENABLED === 'true',
    driverRemindersEnabled: parsed.DRIVER_REMINDERS_ENABLED === 'true',
    serviceClientIds: parsed.SERVICE_CLIENT_IDS,
    nfseProviderApiVersion: parsed.NFSE_PROVIDER_API_VERSION,
    notificationWebhookSecret: parsed.NOTIFICATION_WEBHOOK_SECRET,
    turnstileSecretKey: parsed.TURNSTILE_SECRET_KEY,
    googleMapsApiKey: parsed.GOOGLE_MAPS_API_KEY,
    userAccessTokenSecret: parsed.USER_ACCESS_TOKEN_SECRET,
    aggregateDocumentOcrUrl: parsed.AGGREGATE_DOCUMENT_OCR_URL,
    whatsapp: {
      apiVersion: parsed.WHATSAPP_API_VERSION,
      baseUrl: parsed.WHATSAPP_BASE_URL,
      ...(parsed.WHATSAPP_APP_SECRET === undefined ||
      parsed.WHATSAPP_WEBHOOK_VERIFY_TOKEN === undefined
        ? {}
        : {
            webhook: {
              appSecret: parsed.WHATSAPP_APP_SECRET,
              verifyToken: parsed.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
            },
          }),
    },
    appBaseUrl: parsed.APP_BASE_URL,
    contractorPortalUrl: parsed.CONTRACTOR_PORTAL_URL,
    port: parsed.APP_PORT,
    routingMatrixUrl: parsed.ROUTING_MATRIX_URL,
    postalCodeProviders: {
      awesomeApiUrl: parsed.POSTAL_CODE_AWESOME_API_URL,
      brasilApiUrl: parsed.POSTAL_CODE_BRASIL_API_URL,
      googleApiKey: parsed.GOOGLE_MAPS_API_KEY,
      viaCepUrl: parsed.POSTAL_CODE_VIA_CEP_URL,
    },
    logSinkUrl: parsed.LOG_SINK_URL,
    sentryDsn: parsed.SENTRY_DSN,
    sentryEnvironment: parsed.SENTRY_ENVIRONMENT ?? parsed.APP_ENV,
    vehicleCatalog:
      parsed.FLEET_VEHICLE_CATALOG_URL === undefined
        ? null
        : {
            cacheHours: parsed.FLEET_VEHICLE_CATALOG_CACHE_HOURS,
            url: parsed.FLEET_VEHICLE_CATALOG_URL,
          },
    vapid:
      parsed.VAPID_PUBLIC_KEY && parsed.VAPID_PRIVATE_KEY
        ? {
            publicKey: parsed.VAPID_PUBLIC_KEY,
            privateKey: parsed.VAPID_PRIVATE_KEY,
            subject: parsed.VAPID_SUBJECT ?? 'mailto:admin@transportada.com.br',
          }
        : undefined,
  }
}

function isTrustedLookupUrl(value: string): boolean {
  return (
    /^https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?(?:\/[^\s]*)?$/.test(value) ||
    /^http:\/\/localhost(?::\d{1,5})?(?:\/[^\s]*)?$/.test(value)
  )
}

function isTrustedFrontendOrigin(value: string): boolean {
  return (
    /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/.test(value) ||
    /^http:\/\/localhost(?::\d{1,5})?$/.test(value)
  )
}

export function isTrustedIdentityUrl(value: string): boolean {
  return (
    /^https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%-]*)*$/.test(value) ||
    /^http:\/\/localhost(?::\d{1,5})?(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%-]*)*$/.test(value)
  )
}
