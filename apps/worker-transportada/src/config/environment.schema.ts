/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

import {
  audioTranscriptionEnvironmentShape,
  toAudioTranscriptionEnvironment,
} from './audio-transcription-environment.schema.js'
import type {
  CteSimplesTaxEnvironment,
  CteTechnicalResponsibleEnvironment,
  CnhPictureEnvironment,
  MdfeAutoIssueEnvironment,
  FuelPricePullEnvironment,
  IdentityDocumentBackfillEnvironment,
  WorkerEnvironment,
  EmailDeliveryEnvironment,
} from '../shared/worker.types.js'

const TECHNICAL_RESPONSIBLE_KEYS = [
  'CTE_TECHNICAL_RESPONSIBLE_CNPJ',
  'CTE_TECHNICAL_RESPONSIBLE_CONTACT',
  'CTE_TECHNICAL_RESPONSIBLE_EMAIL',
  'CTE_TECHNICAL_RESPONSIBLE_PHONE',
] as const

const EMAIL_TRANSPORT_KEYS = ['RESEND_API_KEY', 'SMTP_URL'] as const

/**
 * ADR-0047: o crachá do worker para chamar a API. As quatro juntas ou nenhuma — com o endereço sem
 * o segredo, o gatilho subiria e falharia em 401 a cada CT-e autorizado, barulho sem efeito.
 */
const MDFE_AUTO_ISSUE_KEYS = [
  'API_BASE_URL',
  'KEYCLOAK_TOKEN_URL',
  'WORKER_CLIENT_ID',
  'WORKER_CLIENT_SECRET',
] as const

/**
 * Spec 295: a foto da CNH tem credencial própria, com só a permissão `driver.cnh-picture`. Endereço da API
 * e do token são os mesmos do crachá do MDF-e; o id e o segredo declarados exigem os quatro.
 */
const CNH_PICTURE_KEYS = [
  'API_BASE_URL',
  'KEYCLOAK_TOKEN_URL',
  'CNH_PICTURE_CLIENT_ID',
  'CNH_PICTURE_CLIENT_SECRET',
] as const

const DEFAULT_PROVIDER_TIMEOUT_MILLISECONDS = 15_000
const MAX_PROVIDER_TIMEOUT_MILLISECONDS = 60_000

const POSTGRESQL_PROTOCOLS = ['postgres:', 'postgresql:'] as const
const RABBITMQ_PROTOCOLS = ['amqp:', 'amqps:'] as const

const workerEnvironmentSchema = z
  .object({
    ...audioTranscriptionEnvironmentShape,
    ANEEL_BASE_URL: optionalUrl(),
    API_BASE_URL: optionalUrl(),
    // Origem do painel: é dela que sai o desenho da Ada no rodapé do e-mail. Ausente, o rodapé
    // continua assinando — só em texto, porque imagem quebrada assina pior.
    APP_BASE_URL: optionalUrl(),
    KEYCLOAK_ADMIN_CLIENT_ID: optionalText(),
    KEYCLOAK_ADMIN_CLIENT_SECRET: optionalText(),
    KEYCLOAK_ISSUER: optionalUrl(),
    KEYCLOAK_TOKEN_URL: optionalUrl(),
    CNH_PICTURE_CLIENT_ID: optionalText(),
    CNH_PICTURE_CLIENT_SECRET: optionalText(),
    WORKER_CLIENT_ID: optionalText(),
    WORKER_CLIENT_SECRET: optionalText(),
    ANEEL_TIMEOUT_MS: providerTimeout(),
    ANP_BASE_URL: optionalUrl(),
    ANP_TIMEOUT_MS: providerTimeout(),
    APP_ENV: z.string().trim().min(1).default('local'),
    // infRespTec: as quatro juntas ou nenhuma — grupo incompleto é rejeição na SEFAZ.
    CTE_TECHNICAL_RESPONSIBLE_CNPJ: z.string().trim().min(1).optional(),
    CTE_TECHNICAL_RESPONSIBLE_CONTACT: z.string().trim().min(1).optional(),
    CTE_TECHNICAL_RESPONSIBLE_EMAIL: z.string().trim().email().optional(),
    CTE_TECHNICAL_RESPONSIBLE_PHONE: z.string().trim().min(1).optional(),
    /** NT 2026.005: IBS/CBS do Simples no CT-e. Alíquotas em percentual; ausentes, saem 0, CST 000 e cClassTrib 000001. */
    CTE_SN_IBS_RATE: cteSimplesRate(),
    CTE_SN_CBS_RATE: cteSimplesRate(),
    CTE_SN_CST: cteSimplesCode('CTE_SN_CST', /^\d{3}$/),
    CTE_SN_CLASS_TRIB: cteSimplesCode('CTE_SN_CLASS_TRIB', /^\d{6}$/),
    DATABASE_URL: protocolUrl(POSTGRESQL_PROTOCOLS),
    // Produção é o padrão: a NFS-e é trilho de produção (ADR-0035), e instalação de homologação
    // declara o ambiente explicitamente, como o cron sempre fez.
    FISCAL_ENVIRONMENT: z.enum(['homologation', 'production']).default('production'),
    // Remetente e transporte juntos ou nenhum: com um só, o convite sai sem canal e o código morre
    // selado na linha do convite.
    EMAIL_FROM: optionalText(),
    // Web Push (VAPID) do PWA do motorista. Quem entrega a fila de notificações é este worker, então o driver
    // de push precisa das mesmas chaves da API; as duas juntas ou nenhuma (sem elas o canal fica desligado).
    VAPID_PUBLIC_KEY: optionalText(),
    VAPID_PRIVATE_KEY: optionalText(),
    VAPID_SUBJECT: optionalText(),
    // Spec 268: opt-in, nunca em produção. Linhas `sandbox_smtp` do e-mail da contratante saem pelo SMTP_URL.
    CONTRACTOR_MAIL_SANDBOX_SMTP: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    // Com a chave, o e-mail vai pela API HTTPS do Resend e o `SMTP_URL` é ignorado.
    RESEND_API_KEY: optionalText(),
    // Desliga o Resend sem apagar a chave: o e-mail volta ao SMTP_URL (Mailpit no staging).
    EMAIL_RESEND_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    // Lista de e-mails ou domínios (`@exemplo.com.br`) separados por vírgula. Declarada, o worker só
    // entrega a quem estiver nela; ausente, não filtra (produção).
    EMAIL_ALLOWED_RECIPIENTS: optionalText(),
    FOUNDATION_SYNTHETIC_CONSUMER_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    // Emenda 2026-11-05 da ADR-0047: emitir MDF-e sozinho é decisão fiscal do dono, e nasce
    // desligado. O crachá do worker (abaixo) serve também ao canhoto e à baixa do WhatsApp.
    MDFE_AUTO_ISSUE_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    // Vazio é ausente, como na API: `.env.example` traz a chave sem valor.
    DRIVER_REMINDERS_ENABLED: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .enum(['true', 'false'])
        .default('false')
        .transform((value) => value === 'true'),
    ),
    FOUNDATION_SYNTHETIC_EFFECT_DELAY_MS: z.coerce.number().int().min(0).max(30_000).default(0),
    // Spec 071: o `tesseract-server` self-hosted que lê a CNH fotografada. Opcional, e a ausência é
    // silenciosa de propósito — leitura é conveniência para o operador, nunca porta de entrada, e um
    // serviço que não existe não pode reciclar a mensagem do anexo para sempre. Mesma variável e
    // mesma regra de endereço confiável que a API usa, por valor.
    AGGREGATE_DOCUMENT_OCR_URL: optionalTrustedUrl('AGGREGATE_DOCUMENT_OCR_URL'),
    // ADR-0062: a escalada automática do endereço em centroide de município. Opcional, e a ausência
    // **não registra a rotina** — a janela dela pousa em `job_run_routine_missing`, como
    // `fuel.price.pull` faz com as agências. É a mesma chave da API, por valor: lá ela serve a marca
    // humana (degrau 2), aqui a compra automática, e as duas gastam da mesma conta.
    // Vazio é ausente: `.env.example` traz a chave sem valor, e um `min(1)` cru derrubaria o boot de
    // toda instalação que ainda não a preencheu.
    GOOGLE_MAPS_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === undefined || value.length === 0 ? undefined : value)),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    // Endereço público desta instalação, de onde sai a `CallbackUrl` obrigatória do `/emitir`. É a
    // mesma variável que a API usa para registrar a rota do postback — configurar uma sem a outra é
    // emitir sem retorno ou publicar rota que ninguém chama. Não é segredo: o segredo é o token
    // opaco por empresa, que vive selado no envelope da credencial.
    NFSE_CALLBACK_BASE_URL: optionalTrustedUrl('NFSE_CALLBACK_BASE_URL'),
    // Um endereço só: a Nota RP publica um servidor, e é o de produção (ADR-0035).
    NFSE_PROVIDER_BASE_URL: optionalUrl(),
    // Sistema Nacional (spec 345): `production` aqui E credencial de produção no certificado — trava dupla.
    // Sem a variável, `APP_ENV=production` já vale produção (a trava da credencial segue valendo);
    // em 30/11/2026 a falta dela emitiu nota sem valor fiscal em produção (runbook § 5.53).
    NFSE_NACIONAL_ENVIRONMENT: z.enum(['homologation', 'production']).optional(),
    NFSE_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(15_000),
    // Spec 145 D9/D13: o primeiro degrau do orçamento da planta de carga; cada nova tentativa dobra.
    CARGO_LAYOUT_TIME_BUDGET_MS: z.coerce.number().int().min(1_000).max(600_000).default(120_000),
    // Spec 062 T005 — o convite e a recuperação de senha por WhatsApp. Sem segredo aqui: o token é
    // por empresa e vive selado no banco, gravado pela API. A versão da Graph API tem padrão porque
    // a Meta a exige no caminho e ela envelhece; a base existe para apontar para um mock local.
    WHATSAPP_API_VERSION: z
      .string()
      .trim()
      .regex(/^v[0-9]{1,3}\.[0-9]{1,3}$/u, { message: 'WHATSAPP_API_VERSION must look like v23.0' })
      .default('v23.0'),
    WHATSAPP_BASE_URL: optionalUrl(),
    // ⚠️ Nome do template aprovado na Meta, com o código como único parâmetro do corpo. Ausente, o
    // envio cai em texto livre — que a Meta **só aceita dentro da janela de 24 h**, e quem recebe um
    // convite nunca escreveu para o número antes. Ver o buraco declarado na evidência da T005.
    WHATSAPP_CODE_TEMPLATE_LANGUAGE: z.string().trim().min(2).max(10).default('pt_BR'),
    WHATSAPP_INVITATION_TEMPLATE: optionalText(),
    WHATSAPP_PASSWORD_RESET_TEMPLATE: optionalText(),
    QUEUE_PREFIX: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/),
    RABBITMQ_URL: protocolUrl(RABBITMQ_PROTOCOLS),
    /**
     * Matriz de estrada do roteirizador (ADR-0044 §2). Ausente, o consumidor não sobe: sem ela não
     * há como resolver, e um consumidor que consome e falha esvaziaria a fila marcando tudo como
     * `failed`. Melhor a mensagem esperar na fila até o serviço existir.
     */
    ROUTING_MATRIX_URL: optionalUrl(),
    /**
     * Spec 069: o degrau 1 da cascata de geocodificação. Vazio, o CEP não resolve e todo endereço
     * novo cai no centroide de município — que sai marcado e fora da otimização. A sugestão continua
     * saindo; ela só fica pobre, e diz isso na tela.
     */
    POSTAL_CODE_BRASIL_API_URL: optionalUrl(),
    LOG_SINK_URL: optionalUrl(),
    SENTRY_DSN: optionalUrl(),
    SMTP_URL: optionalUrl(),
    SENTRY_ENVIRONMENT: optionalText(),
    /**
     * Spec 292 T9: o token da rota interna que transcreve o áudio do bot do WhatsApp. Ausente (ou sem
     * a transcrição configurada), a rota não existe. A API manda o mesmo valor.
     */
    BOT_AUDIO_TRANSCRIPTION_TOKEN: optionalText().refine(
      (value) => value === undefined || value.length >= 32,
      'BOT_AUDIO_TRANSCRIPTION_TOKEN must have at least 32 characters',
    ),
    /**
     * Spec 292 T9: o texto de contexto do whisper no áudio do bot (a grafia da marca e da frase de
     * chamada). Lido pelo `bin/whisper-cli-bot.sh` da imagem; aqui só liga o invólucro.
     */
    BOT_AUDIO_TRANSCRIPTION_PROMPT: optionalText().refine(
      (value) => value === undefined || value.length <= 300,
      'BOT_AUDIO_TRANSCRIPTION_PROMPT must have at most 300 characters',
    ),
    /**
     * Spec 294 T4.8: o OCR local do canhoto que o bot lê (ADR 0113 §5). Ausente, vale o padrão do ambiente: **ligado fora
     * de produção, desligado em produção** (pico de ~740 MB de memória por leitura; liga-se com `true` depois do staging).
     */
    CANHOTO_OCR_ENABLED: optionalText().refine(
      (value) => value === undefined || value === 'true' || value === 'false',
      'CANHOTO_OCR_ENABLED must be true or false',
    ),
    /** Onde a imagem grava os modelos do PP-OCRv4 (Dockerfile). Ausente, o OCR não existe, ligado ou não. */
    CANHOTO_OCR_MODEL_DIR: optionalText(),
    /**
     * Spec 344 D6: a segunda passada da rotina `trip.canhoto.read` (OCR do Nº/Série impresso no canhoto). Flag própria,
     * **desligada em todo ambiente** até ser pedida com `true` (memória medida em staging antes de produção). Usa os mesmos
     * modelos (`CANHOTO_OCR_MODEL_DIR`) e a mesma thread do OCR do bot quando os dois estão ligados.
     */
    CANHOTO_NUMBER_OCR_ENABLED: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .enum(['true', 'false'], { message: 'CANHOTO_NUMBER_OCR_ENABLED must be true or false' })
        .default('false')
        .transform((value) => value === 'true'),
    ),
    /**
     * Spec 301: domínios EXTRAS em que `notas@<domínio>` também é a caixa de XML de NF-e (além do domínio de resposta da empresa),
     * separados por vírgula. Serve ao apelido curto que o e-mail comum da empresa encaminha para a caixa de entrada.
     */
    NFE_XML_MAILBOX_DOMAINS: optionalText().refine(
      (value) =>
        value === undefined ||
        value
          .split(',')
          .every((domain) =>
            /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u.test(
              domain.trim().toLowerCase(),
            ),
          ),
      'NFE_XML_MAILBOX_DOMAINS must be a comma-separated list of domains',
    ),
    CANHOTO_OCR_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120_000).default(30_000),
    /** A rede privada do Railway é IPv6: lá vale `::` para a API alcançar a rota interna. */
    WORKER_HOSTNAME: optionalText(),
    WORKER_PORT: z.coerce.number().int().min(0).max(65_535).default(53_002),
    WORKER_PREFETCH: z.coerce.number().int().min(1).max(100).default(1),
  })
  .superRefine((environment, context) => {
    // Spec 344 D6: a passada pedida sem modelos na imagem não pode virar silêncio.
    if (environment.CANHOTO_NUMBER_OCR_ENABLED && environment.CANHOTO_OCR_MODEL_DIR === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'CANHOTO_NUMBER_OCR_ENABLED=true requires CANHOTO_OCR_MODEL_DIR',
        path: ['CANHOTO_NUMBER_OCR_ENABLED', 'CANHOTO_OCR_MODEL_DIR'],
      })
    }

    const declared = TECHNICAL_RESPONSIBLE_KEYS.filter(
      (key) => environment[key] !== undefined,
    ).length
    if (declared > 0 && declared < TECHNICAL_RESPONSIBLE_KEYS.length) {
      context.addIssue({
        code: 'custom',
        message: 'The technical responsible requires every field or none',
        path: [...TECHNICAL_RESPONSIBLE_KEYS],
      })
    }

    const hasEmailTransport = EMAIL_TRANSPORT_KEYS.some((key) => environment[key] !== undefined)
    if (hasEmailTransport !== (environment.EMAIL_FROM !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Email delivery requires both the sender and a transport (Resend or SMTP) or none',
        path: ['EMAIL_FROM', ...EMAIL_TRANSPORT_KEYS],
      })
    }

    if (environment.APP_ENV === 'production') {
      if (!environment.EMAIL_RESEND_ENABLED) {
        context.addIssue({
          code: 'custom',
          message: 'EMAIL_RESEND_ENABLED=false is forbidden in production',
          path: ['EMAIL_RESEND_ENABLED'],
        })
      }
      if (environment.EMAIL_ALLOWED_RECIPIENTS !== undefined) {
        context.addIssue({
          code: 'custom',
          message: 'EMAIL_ALLOWED_RECIPIENTS is forbidden in production',
          path: ['EMAIL_ALLOWED_RECIPIENTS'],
        })
      }
    }

    if (
      !environment.EMAIL_RESEND_ENABLED &&
      environment.SMTP_URL === undefined &&
      environment.EMAIL_FROM !== undefined
    ) {
      context.addIssue({
        code: 'custom',
        message: 'EMAIL_RESEND_ENABLED=false requires SMTP_URL',
        path: ['EMAIL_RESEND_ENABLED', 'SMTP_URL'],
      })
    }

    /**
     * `API_BASE_URL` sozinha não conta: ela serve também à baixa de comandos do WhatsApp e à marca
     * do e-mail, e `KEYCLOAK_TOKEN_URL` serve também à foto da CNH. O MDF-e automático liga pelo id e
     * pelo segredo do client, e declarado um deles, as quatro são exigidas.
     */
    const declaredAutoIssueCredentials = MDFE_AUTO_ISSUE_KEYS.filter(
      (key) =>
        key !== 'API_BASE_URL' && key !== 'KEYCLOAK_TOKEN_URL' && environment[key] !== undefined,
    ).length
    const declaredAutoIssueKeys = MDFE_AUTO_ISSUE_KEYS.filter(
      (key) => environment[key] !== undefined,
    ).length
    if (declaredAutoIssueCredentials > 0 && declaredAutoIssueKeys < MDFE_AUTO_ISSUE_KEYS.length) {
      context.addIssue({
        code: 'custom',
        message: 'The automatic MDF-e trigger requires every credential or none',
        path: [...MDFE_AUTO_ISSUE_KEYS],
      })
    }

    if (
      environment.MDFE_AUTO_ISSUE_ENABLED &&
      declaredAutoIssueKeys < MDFE_AUTO_ISSUE_KEYS.length
    ) {
      context.addIssue({
        code: 'custom',
        message: 'MDFE_AUTO_ISSUE_ENABLED=true requires the worker credentials',
        path: ['MDFE_AUTO_ISSUE_ENABLED', ...MDFE_AUTO_ISSUE_KEYS],
      })
    }

    const declaredCnhPictureCredentials = [
      environment.CNH_PICTURE_CLIENT_ID,
      environment.CNH_PICTURE_CLIENT_SECRET,
    ].filter((value) => value !== undefined).length
    const declaredCnhPictureKeys = CNH_PICTURE_KEYS.filter(
      (key) => environment[key] !== undefined,
    ).length
    if (declaredCnhPictureCredentials > 0 && declaredCnhPictureKeys < CNH_PICTURE_KEYS.length) {
      context.addIssue({
        code: 'custom',
        message: 'The CNH picture credential requires every key or none',
        path: [...CNH_PICTURE_KEYS],
      })
    }

    if (environment.CONTRACTOR_MAIL_SANDBOX_SMTP) {
      if (environment.APP_ENV === 'production') {
        context.addIssue({
          code: 'custom',
          message: 'The contractor mail sandbox is forbidden in production',
          path: ['CONTRACTOR_MAIL_SANDBOX_SMTP'],
        })
      }
      if (environment.SMTP_URL === undefined || environment.EMAIL_FROM === undefined) {
        context.addIssue({
          code: 'custom',
          message: 'The contractor mail sandbox requires SMTP_URL and EMAIL_FROM',
          path: ['SMTP_URL', 'EMAIL_FROM'],
        })
      }
    }

    if (environment.APP_ENV === 'production' && environment.FOUNDATION_SYNTHETIC_CONSUMER_ENABLED) {
      context.addIssue({
        code: 'custom',
        message: 'The foundation synthetic consumer is forbidden in production',
        path: ['FOUNDATION_SYNTHETIC_CONSUMER_ENABLED'],
      })
    }
  })

export class WorkerConfigurationError extends Error {
  override readonly name = 'WorkerConfigurationError'

  constructor() {
    super('Invalid worker environment configuration')
  }
}

export function parseWorkerEnvironment(
  environment: Record<string, string | undefined>,
): WorkerEnvironment {
  const result = workerEnvironmentSchema.safeParse(environment)
  if (!result.success) {
    throw new WorkerConfigurationError()
  }

  const technicalResponsible = toTechnicalResponsible(result.data)
  const cteSimplesTax = toCteSimplesTax(result.data)
  const identityDocumentBackfill = toIdentityDocumentBackfill(result.data)
  const mdfeAutoIssue = toMdfeAutoIssue(result.data)
  const cnhPicture = toCnhPicture(result.data)

  return {
    apiBaseUrl: result.data.API_BASE_URL,
    appBaseUrl: result.data.APP_BASE_URL,
    ...(result.data.AGGREGATE_DOCUMENT_OCR_URL === undefined
      ? {}
      : { aggregateDocumentOcrUrl: result.data.AGGREGATE_DOCUMENT_OCR_URL }),
    appEnv: result.data.APP_ENV,
    ...toAudioTranscriptionEnvironment(result.data),
    cargoLayoutTimeBudgetMs: result.data.CARGO_LAYOUT_TIME_BUDGET_MS,
    ...(result.data.GOOGLE_MAPS_API_KEY === undefined
      ? {}
      : { googleMapsApiKey: result.data.GOOGLE_MAPS_API_KEY }),
    ...(technicalResponsible === undefined
      ? {}
      : { cteTechnicalResponsible: technicalResponsible }),
    ...(cteSimplesTax === undefined ? {} : { cteSimplesTax }),
    databaseUrl: result.data.DATABASE_URL,
    fiscalEnvironment: result.data.FISCAL_ENVIRONMENT,
    fuelPricePull: toFuelPricePull(result.data),
    ...(identityDocumentBackfill === undefined ? {} : { identityDocumentBackfill }),
    ...toEmailDelivery(result.data),
    ...(result.data.VAPID_PUBLIC_KEY !== undefined && result.data.VAPID_PRIVATE_KEY !== undefined
      ? {
          vapid: {
            privateKey: result.data.VAPID_PRIVATE_KEY,
            publicKey: result.data.VAPID_PUBLIC_KEY,
            subject: result.data.VAPID_SUBJECT ?? 'mailto:admin@transportada.com.br',
          },
        }
      : {}),
    ...toEmailRecipientGuard(result.data),
    ...((result.data.CONTRACTOR_MAIL_SANDBOX_SMTP || !result.data.EMAIL_RESEND_ENABLED) &&
    result.data.SMTP_URL !== undefined &&
    result.data.EMAIL_FROM !== undefined
      ? { contractorMailSandbox: { from: result.data.EMAIL_FROM, smtpUrl: result.data.SMTP_URL } }
      : {}),
    foundationSyntheticConsumerEnabled: result.data.FOUNDATION_SYNTHETIC_CONSUMER_ENABLED,
    foundationSyntheticEffectDelayMs: result.data.FOUNDATION_SYNTHETIC_EFFECT_DELAY_MS,
    logLevel: result.data.LOG_LEVEL,
    ...(cnhPicture === undefined ? {} : { cnhPicture }),
    ...(mdfeAutoIssue === undefined ? {} : { mdfeAutoIssue }),
    mdfeAutoIssueEnabled: result.data.MDFE_AUTO_ISSUE_ENABLED,
    driverRemindersEnabled: result.data.DRIVER_REMINDERS_ENABLED,
    nfseProvider: {
      baseUrl: result.data.NFSE_PROVIDER_BASE_URL,
      callbackBaseUrl: result.data.NFSE_CALLBACK_BASE_URL,
      nacionalEnvironment:
        result.data.NFSE_NACIONAL_ENVIRONMENT ??
        (result.data.APP_ENV === 'production' ? 'production' : 'homologation'),
      timeoutMilliseconds: result.data.NFSE_PROVIDER_TIMEOUT_MS,
    },
    whatsapp: {
      apiVersion: result.data.WHATSAPP_API_VERSION,
      baseUrl: result.data.WHATSAPP_BASE_URL,
      codeTemplateLanguage: result.data.WHATSAPP_CODE_TEMPLATE_LANGUAGE,
      invitationTemplate: result.data.WHATSAPP_INVITATION_TEMPLATE,
      passwordResetTemplate: result.data.WHATSAPP_PASSWORD_RESET_TEMPLATE,
    },
    ...(result.data.BOT_AUDIO_TRANSCRIPTION_TOKEN === undefined
      ? {}
      : { botAudioTranscriptionToken: result.data.BOT_AUDIO_TRANSCRIPTION_TOKEN }),
    ...(result.data.BOT_AUDIO_TRANSCRIPTION_PROMPT === undefined
      ? {}
      : { botAudioTranscriptionPrompt: result.data.BOT_AUDIO_TRANSCRIPTION_PROMPT }),
    ...toCanhotoOcrEnvironment(result.data),
    ...toCanhotoNumberOcrEnvironment(result.data),
    nfeXmlMailboxDomains: (result.data.NFE_XML_MAILBOX_DOMAINS ?? '')
      .split(',')
      .map((domain) => domain.trim().toLowerCase())
      .filter((domain) => domain.length > 0),
    hostname: result.data.WORKER_HOSTNAME ?? '0.0.0.0',
    port: result.data.WORKER_PORT,
    prefetch: result.data.WORKER_PREFETCH,
    queuePrefix: result.data.QUEUE_PREFIX,
    rabbitMqUrl: result.data.RABBITMQ_URL,
    routingMatrixUrl: result.data.ROUTING_MATRIX_URL,
    postalCodeBrasilApiUrl: result.data.POSTAL_CODE_BRASIL_API_URL,
    logSinkUrl: result.data.LOG_SINK_URL,
    sentryDsn: result.data.SENTRY_DSN,
    sentryEnvironment: result.data.SENTRY_ENVIRONMENT ?? result.data.APP_ENV,
  }
}

/**
 * Duas agências, um bloco: quem decide se ele existe é a **presença** de um dos dois endereços.
 * Nenhum declarado é instalação que não coleta preço; um só derruba o boot, porque meia série
 * gravada é tela com preço sem dizer que está incompleta.
 */
function toFuelPricePull(
  data: Readonly<{
    ANEEL_BASE_URL?: string | undefined
    ANEEL_TIMEOUT_MS: number
    ANP_BASE_URL?: string | undefined
    ANP_TIMEOUT_MS: number
  }>,
): FuelPricePullEnvironment | undefined {
  if (data.ANEEL_BASE_URL === undefined && data.ANP_BASE_URL === undefined) return undefined
  if (data.ANEEL_BASE_URL === undefined || data.ANP_BASE_URL === undefined) {
    throw new WorkerConfigurationError()
  }

  return {
    aneelBaseUrl: data.ANEEL_BASE_URL,
    aneelTimeoutMilliseconds: data.ANEEL_TIMEOUT_MS,
    anpBaseUrl: data.ANP_BASE_URL,
    anpTimeoutMilliseconds: data.ANP_TIMEOUT_MS,
  }
}

/**
 * As três juntas ou nenhuma. Ausentes, a rotina de backfill não é registrada e a janela dela pousa
 * em `job_run_routine_missing` — que é a verdade: não há provedor para escrever atributo nenhum.
 * Um grupo pela metade derruba o boot, como o da agência: credencial de admin incompleta é engano
 * de configuração, não escolha de não usar.
 */
function toIdentityDocumentBackfill(
  data: Readonly<{
    KEYCLOAK_ADMIN_CLIENT_ID?: string | undefined
    KEYCLOAK_ADMIN_CLIENT_SECRET?: string | undefined
    KEYCLOAK_ISSUER?: string | undefined
  }>,
): IdentityDocumentBackfillEnvironment | undefined {
  const values = [
    data.KEYCLOAK_ADMIN_CLIENT_ID,
    data.KEYCLOAK_ADMIN_CLIENT_SECRET,
    data.KEYCLOAK_ISSUER,
  ]
  if (values.every((value) => value === undefined)) return undefined
  if (values.some((value) => value === undefined)) throw new WorkerConfigurationError()

  return {
    clientId: data.KEYCLOAK_ADMIN_CLIENT_ID as string,
    clientSecret: data.KEYCLOAK_ADMIN_CLIENT_SECRET as string,
    issuer: data.KEYCLOAK_ISSUER as string,
  }
}

/** Ausente é gatilho desligado: a instalação sem crachá continua emitindo MDF-e à mão. */
function toMdfeAutoIssue(
  data: Readonly<{
    [TKey in (typeof MDFE_AUTO_ISSUE_KEYS)[number]]?: string | undefined
  }>,
): MdfeAutoIssueEnvironment | undefined {
  const apiBaseUrl = data.API_BASE_URL
  const tokenUrl = data.KEYCLOAK_TOKEN_URL
  const clientId = data.WORKER_CLIENT_ID
  const clientSecret = data.WORKER_CLIENT_SECRET
  if (
    apiBaseUrl === undefined ||
    tokenUrl === undefined ||
    clientId === undefined ||
    clientSecret === undefined
  ) {
    return undefined
  }
  return { apiBaseUrl, clientId, clientSecret, tokenUrl }
}

/** Ausente é foto da CNH desligada: a leitura dos campos do documento segue igual. */
function toCnhPicture(
  data: Readonly<{
    [TKey in (typeof CNH_PICTURE_KEYS)[number]]?: string | undefined
  }>,
): CnhPictureEnvironment | undefined {
  const apiBaseUrl = data.API_BASE_URL
  const tokenUrl = data.KEYCLOAK_TOKEN_URL
  const clientId = data.CNH_PICTURE_CLIENT_ID
  const clientSecret = data.CNH_PICTURE_CLIENT_SECRET
  if (
    apiBaseUrl === undefined ||
    tokenUrl === undefined ||
    clientId === undefined ||
    clientSecret === undefined
  ) {
    return undefined
  }
  return { apiBaseUrl, clientId, clientSecret, tokenUrl }
}

function providerTimeout() {
  return z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PROVIDER_TIMEOUT_MILLISECONDS)
    .default(DEFAULT_PROVIDER_TIMEOUT_MILLISECONDS)
}

/**
 * Como `optionalUrl`, mas só aceita https — ou http em localhost, para o ambiente de máquina. A v2
 * exige callback https e suspende a integração de quem publica endereço que não responde; http em
 * domínio público é o caminho mais curto para a suspensão. Mesma regra da API, por valor.
 */
function optionalTrustedUrl(key: string): z.ZodType<string | undefined, string | undefined> {
  return z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || isTrustedCallbackUrl(value), {
      message: `${key} must be an HTTPS URL or an HTTP localhost URL`,
    })
    .optional()
}

function isTrustedCallbackUrl(value: string): boolean {
  return (
    /^https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?(?:\/[^\s]*)?$/.test(value) ||
    /^http:\/\/localhost(?::\d{1,5})?(?:\/[^\s]*)?$/.test(value)
  )
}

/** Vazio é o padrão e significa desligado; preenchido e torto falha o boot. */
function optionalUrl(): z.ZodType<string | undefined, string | undefined> {
  return z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || URL.canParse(value), {
      message: 'Invalid URL',
    })
    .optional()
}

/** Percentual com até duas casas, como o XML do CT-e o escreve. Vazio é ausente. */
function cteSimplesRate() {
  return optionalText().refine(
    (value) => value === undefined || /^\d{1,2}(\.\d{1,2})?$/.test(value),
    'Simples Nacional rate must be a percentage such as 0.10',
  )
}

function cteSimplesCode(name: string, pattern: RegExp) {
  return optionalText().refine(
    (value) => value === undefined || pattern.test(value),
    `${name} has an invalid format`,
  )
}

function toCteSimplesTax(
  data: Readonly<{
    CTE_SN_CBS_RATE?: string | undefined
    CTE_SN_CLASS_TRIB?: string | undefined
    CTE_SN_CST?: string | undefined
    CTE_SN_IBS_RATE?: string | undefined
  }>,
): CteSimplesTaxEnvironment | undefined {
  const tax = {
    ...(data.CTE_SN_CST === undefined ? {} : { cst: data.CTE_SN_CST }),
    ...(data.CTE_SN_CLASS_TRIB === undefined ? {} : { cClassTrib: data.CTE_SN_CLASS_TRIB }),
    ...(data.CTE_SN_IBS_RATE === undefined ? {} : { pIbs: Number(data.CTE_SN_IBS_RATE) }),
    ...(data.CTE_SN_CBS_RATE === undefined ? {} : { pCbs: Number(data.CTE_SN_CBS_RATE) }),
  }
  return Object.keys(tax).length === 0 ? undefined : tax
}

function toTechnicalResponsible(
  data: Readonly<{
    [TKey in (typeof TECHNICAL_RESPONSIBLE_KEYS)[number]]?: string | undefined
  }>,
): CteTechnicalResponsibleEnvironment | undefined {
  const cnpj = data.CTE_TECHNICAL_RESPONSIBLE_CNPJ
  const xContato = data.CTE_TECHNICAL_RESPONSIBLE_CONTACT
  const email = data.CTE_TECHNICAL_RESPONSIBLE_EMAIL
  const fone = data.CTE_TECHNICAL_RESPONSIBLE_PHONE
  if (cnpj === undefined || xContato === undefined || email === undefined || fone === undefined) {
    return undefined
  }
  return { cnpj, email, fone, xContato }
}

function protocolUrl<const TProtocols extends readonly string[]>(
  protocols: TProtocols,
): z.ZodString {
  return z
    .string()
    .url()
    .refine((value) => protocols.includes(new URL(value).protocol), {
      message: 'Unsupported connection protocol',
    })
}

/** Declarada e vazia é ausência: o `.env.example` escreve o padrão desligado sem derrubar o boot. */
function optionalText(): z.ZodType<string | undefined, string | undefined> {
  return z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .optional()
}

function toEmailDelivery(
  environment: Readonly<{
    EMAIL_ALLOWED_RECIPIENTS?: string | undefined
    EMAIL_FROM?: string | undefined
    EMAIL_RESEND_ENABLED: boolean
    RESEND_API_KEY?: string | undefined
    SMTP_URL?: string | undefined
  }>,
): { readonly emailDelivery?: EmailDeliveryEnvironment } {
  if (environment.EMAIL_FROM === undefined) return {}
  const allowedRecipients = parseAllowedRecipients(environment.EMAIL_ALLOWED_RECIPIENTS)
  const filter = allowedRecipients === undefined ? {} : { allowedRecipients }
  if (environment.RESEND_API_KEY !== undefined && environment.EMAIL_RESEND_ENABLED) {
    return {
      emailDelivery: {
        ...filter,
        from: environment.EMAIL_FROM,
        transport: { apiKey: environment.RESEND_API_KEY, kind: 'resend' },
      },
    }
  }
  if (environment.SMTP_URL === undefined) return {}
  return {
    emailDelivery: {
      ...filter,
      from: environment.EMAIL_FROM,
      transport: { kind: 'smtp', smtpUrl: environment.SMTP_URL },
    },
  }
}

/** O e-mail da contratante não passa pelo `emailDelivery`: a trava chega a ele por aqui. */
function toEmailRecipientGuard(
  environment: Readonly<{
    EMAIL_ALLOWED_RECIPIENTS?: string | undefined
    EMAIL_RESEND_ENABLED: boolean
  }>,
): Pick<WorkerEnvironment, 'emailAllowedRecipients' | 'emailResendDisabled'> {
  const allowedRecipients = parseAllowedRecipients(environment.EMAIL_ALLOWED_RECIPIENTS)
  return {
    ...(allowedRecipients === undefined ? {} : { emailAllowedRecipients: allowedRecipients }),
    ...(environment.EMAIL_RESEND_ENABLED ? {} : { emailResendDisabled: true as const }),
  }
}

function parseAllowedRecipients(raw: string | undefined): readonly string[] | undefined {
  if (raw === undefined) return undefined
  const entries = raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== '')
  return entries.length === 0 ? undefined : entries
}

/**
 * Spec 344 D6: só existe com a flag ligada **e** os modelos na imagem. Ligada sem `CANHOTO_OCR_MODEL_DIR` já foi
 * recusada no `superRefine` (derruba o boot).
 */
function toCanhotoNumberOcrEnvironment(
  environment: Readonly<{
    CANHOTO_NUMBER_OCR_ENABLED: boolean
    CANHOTO_OCR_MODEL_DIR: string | undefined
    CANHOTO_OCR_TIMEOUT_MS: number
  }>,
): { readonly canhotoNumberOcr?: NonNullable<WorkerEnvironment['canhotoNumberOcr']> } {
  if (!environment.CANHOTO_NUMBER_OCR_ENABLED || environment.CANHOTO_OCR_MODEL_DIR === undefined) {
    return {}
  }
  return {
    canhotoNumberOcr: {
      modelDirectory: environment.CANHOTO_OCR_MODEL_DIR,
      timeoutMilliseconds: environment.CANHOTO_OCR_TIMEOUT_MS,
    },
  }
}

/** Spec 294 T4.8: ligado fora de produção, desligado em produção; sem o diretório dos modelos, não existe. */
function toCanhotoOcrEnvironment(
  environment: Readonly<{
    APP_ENV: string
    CANHOTO_OCR_ENABLED: string | undefined
    CANHOTO_OCR_MODEL_DIR: string | undefined
    CANHOTO_OCR_TIMEOUT_MS: number
  }>,
): { readonly canhotoOcr?: NonNullable<WorkerEnvironment['canhotoOcr']> } {
  const isEnabled = environment.CANHOTO_OCR_ENABLED ?? String(environment.APP_ENV !== 'production')
  if (isEnabled !== 'true' || environment.CANHOTO_OCR_MODEL_DIR === undefined) return {}
  return {
    canhotoOcr: {
      modelDirectory: environment.CANHOTO_OCR_MODEL_DIR,
      timeoutMilliseconds: environment.CANHOTO_OCR_TIMEOUT_MS,
    },
  }
}
