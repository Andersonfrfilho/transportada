/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { LogLevel } from '@adatechnology/logger'

/** infRespTec — quem desenvolveu o sistema emissor, declarado por instalação. */
export type CteSimplesTaxEnvironment = {
  readonly cst?: string
  readonly cClassTrib?: string
  readonly pIbs?: number
  readonly pCbs?: number
}

export type CteTechnicalResponsibleEnvironment = {
  readonly cnpj: string
  readonly email: string
  readonly fone: string
  readonly xContato: string
}

/** Remetente e conexão SMTP da instalação — em dev aponta para o Mailpit do `docker-compose.yml`. */
/**
 * O e-mail sai só daqui (a API enfileira). Resend vai por HTTPS e é o de produção; SMTP fica para o
 * ambiente local, onde o Mailpit escuta — porta SMTP de saída é o que trava em hospedagem.
 */
export type EmailDeliveryEnvironment = {
  /** Declarada, só estes e-mails (ou domínios `@x`) recebem; ausente não filtra. */
  readonly allowedRecipients?: readonly string[]
  readonly from: string
  readonly transport:
    | { readonly kind: 'resend'; readonly apiKey: string }
    | { readonly kind: 'smtp'; readonly smtpUrl: string }
}

/**
 * O endereço da Nota RP é da instalação, e é um só — o provedor publica um servidor, o de produção
 * (ADR-0035). Ausente significa provedor não contratado: o trilho continua subindo e drenando, e a
 * tentativa registra a causa própria em vez de bater numa URL vazia.
 */
export type NfseProviderEnvironment = {
  readonly baseUrl: string | undefined
  /** Origem pública desta instalação: é dela que sai a `CallbackUrl` obrigatória do `/emitir`. */
  readonly callbackBaseUrl: string | undefined
  /** Ambiente do Sistema Nacional; produção só com a credencial também de produção (trava dupla). */
  readonly nacionalEnvironment: 'homologation' | 'production'
  readonly timeoutMilliseconds: number
}

export type NfseFiscalEnvironment = 'homologation' | 'production'

/**
 * Configuração do trilho de coleta do preço de referência, resolvida só quando o ambiente declara
 * alguma agência. São **duas** na mesma rotina: a ANP publica o litro e a ANEEL, o megawatt-hora.
 */
/** Credencial de administração do realm, usada só pelo backfill do documento. */
export type IdentityDocumentBackfillEnvironment = {
  readonly clientId: string
  readonly clientSecret: string
  readonly issuer: string
}

/** Spec 264: ausente (sem modelo) a rotina `conversation.audio.transcribe` não é registrada. */
export type AudioTranscriptionEnvironment = {
  readonly batchSize: number
  readonly binaryPath: string
  readonly language: string
  readonly maxDurationMilliseconds: number
  readonly modelPath: string
  readonly recoveryWindowHours: number
  readonly threads: number
  readonly timeoutMilliseconds: number
}

export type FuelPricePullEnvironment = {
  readonly aneelBaseUrl: string
  readonly aneelTimeoutMilliseconds: number
  readonly anpBaseUrl: string
  readonly anpTimeoutMilliseconds: number
}

/** ADR-0047: o crachá do worker. O segredo nunca sai daqui para log ou métrica. */
export type MdfeAutoIssueEnvironment = {
  readonly apiBaseUrl: string
  readonly clientId: string
  readonly clientSecret: string
  readonly tokenUrl: string
}

/** Spec 295: o crachá só da foto da CNH (`driver.cnh-picture`); o segredo nunca sai daqui para log ou métrica. */
export type CnhPictureEnvironment = {
  readonly apiBaseUrl: string
  readonly clientId: string
  readonly clientSecret: string
  readonly tokenUrl: string
}

export type WorkerEnvironment = {
  /**
   * O `tesseract-server` que lê a CNH fotografada do anexo da candidatura (spec 071). Ausente
   * desliga o OCR em silêncio: a leitura é conveniência para o operador, nunca porta de entrada, e
   * serviço que não existe não pode reciclar a mensagem do anexo para sempre.
   */
  readonly aggregateDocumentOcrUrl?: string
  /** ADR-0062: sem ela a rotina `geocoding.refine` não é registrada. */
  readonly googleMapsApiKey?: string
  /** Endereço da própria API. Hoje o e-mail de código lê dele a marca pública da instalação. */
  readonly apiBaseUrl: string | undefined
  /** Origem do painel, de onde o rodapé do e-mail carrega o desenho da Ada. */
  readonly appBaseUrl: string | undefined
  readonly audioTranscription?: AudioTranscriptionEnvironment
  readonly appEnv: string
  /** Spec 145 D13: o primeiro degrau do orçamento da planta de carga, em ms. */
  readonly cargoLayoutTimeBudgetMs: number
  /**
   * Spec 268: presente só com `CONTRACTOR_MAIL_SANDBOX_SMTP=true` (nunca em produção). Linhas de e-mail da
   * contratante marcadas `sandbox_smtp` saem por este SMTP (Mailpit), nunca pelo Resend.
   */
  readonly contractorMailSandbox?: { readonly from: string; readonly smtpUrl: string }
  readonly cteTechnicalResponsible?: CteTechnicalResponsibleEnvironment
  readonly cteSimplesTax?: CteSimplesTaxEnvironment
  readonly databaseUrl: string
  /** Ausente desliga a entrega por e-mail: o convite é criado, mas o código não sai daqui. */
  readonly emailDelivery?: EmailDeliveryEnvironment
  /** Chaves VAPID do Web Push; ausentes, o canal de push fica sem driver e a entrega falha alto. */
  readonly vapid?: {
    readonly privateKey: string
    readonly publicKey: string
    readonly subject: string
  }
  /** `EMAIL_ALLOWED_RECIPIENTS` (nunca em produção), também para o e-mail da contratante. */
  readonly emailAllowedRecipients?: readonly string[]
  /** `EMAIL_RESEND_ENABLED=false` (nunca em produção): o e-mail da contratante sai pelo sandbox SMTP. */
  readonly emailResendDisabled?: true
  /**
   * O ambiente fiscal da instalação. Hoje só a reconciliação de NFS-e o lê, para casar a credencial
   * do provedor: a Nota RP publica um servidor só (ADR-0035), e quem separa uma instalação da outra
   * é a credencial selada por empresa.
   */
  readonly fiscalEnvironment: NfseFiscalEnvironment
  readonly fuelPricePull: FuelPricePullEnvironment | undefined
  readonly identityDocumentBackfill?: IdentityDocumentBackfillEnvironment
  readonly nfseProvider: NfseProviderEnvironment
  readonly foundationSyntheticConsumerEnabled: boolean
  readonly foundationSyntheticEffectDelayMs: number
  readonly cnhPicture?: CnhPictureEnvironment
  readonly mdfeAutoIssue?: MdfeAutoIssueEnvironment
  /** `MDFE_AUTO_ISSUE_ENABLED`: o crachá sozinho não emite MDF-e; desligado por padrão. */
  readonly mdfeAutoIssueEnabled: boolean
  /** `DRIVER_REMINDERS_ENABLED`: o interruptor global dos lembretes do motorista; desligado por padrão. */
  readonly driverRemindersEnabled: boolean
  readonly logLevel: LogLevel
  /**
   * Spec 062 T005 — a Graph API da Meta, sem segredo: o token é por empresa e vive selado no banco.
   * Os dois nomes de template são opcionais, e ausentes o envio cai em texto livre — que só vale
   * dentro da janela de 24 h.
   */
  readonly whatsapp: {
    readonly apiVersion: string
    readonly baseUrl: string | undefined
    readonly codeTemplateLanguage: string
    readonly invitationTemplate: string | undefined
    readonly passwordResetTemplate: string | undefined
  }
  /** Spec 292 T9: o token da rota interna de transcrição do áudio do bot; ausente, a rota não existe. */
  readonly botAudioTranscriptionToken?: string
  /** Spec 292 T9: o texto de contexto do whisper no áudio do bot; presente, liga o invólucro com prompt. */
  readonly botAudioTranscriptionPrompt?: string
  /** Spec 294 T4.8: o OCR local do canhoto do bot; ausente, a rota interna não existe. */
  readonly canhotoOcr?: { readonly modelDirectory: string; readonly timeoutMilliseconds: number }
  /** Spec 344 D6: a segunda passada (OCR do Nº/Série) da rotina `trip.canhoto.read`; ausente, a passada não roda. */
  readonly canhotoNumberOcr?: {
    readonly modelDirectory: string
    readonly timeoutMilliseconds: number
  }
  /** Spec 301: domínios extras em que `notas@` também é a caixa de XML de NF-e. */
  readonly nfeXmlMailboxDomains: readonly string[]
  readonly hostname: string
  readonly port: number
  readonly prefetch: number
  readonly queuePrefix: string
  readonly rabbitMqUrl: string
  /** Ausente sem OSRM: o consumidor de roteiro não sobe (ADR-0044 §2). */
  readonly routingMatrixUrl: string | undefined
  /** Spec 069: o degrau 1 da cascata. Vazio, todo endereço novo cai no centroide de município. */
  readonly postalCodeBrasilApiUrl: string | undefined
  /** Destino HTTP do log estruturado; ausente mantém só o stdout. */
  readonly logSinkUrl: string | undefined
  readonly sentryDsn: string | undefined
  readonly sentryEnvironment: string
}

export type HealthDependencyPort = {
  healthCheck(): Promise<{ readonly healthy: true }>
}

export type DatabasePort = HealthDependencyPort & {
  close(): Promise<void>
}

export type RabbitMqPort = DatabasePort

export type WorkerLogger = {
  error(message: string, metadata?: Record<string, unknown>): void
  info(message: string, metadata?: Record<string, unknown>): void
  warn(message: string, metadata?: Record<string, unknown>): void
}

export type DependencyStatus = 'up' | 'down'

export type WorkerHealthResponse = {
  readonly service: 'worker'
  readonly status: 'ok' | 'degraded'
  readonly timestamp: string
  readonly dependencies?: {
    readonly database: DependencyStatus
    readonly rabbitmq: DependencyStatus
    readonly storage: DependencyStatus
  }
}

export type RequestTimeoutPort = {
  timeout(request: Request, seconds: number): void
}

export type StoppableHealthServer = {
  stop(): Promise<void>
}
